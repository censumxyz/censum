// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {CensumBase, CensumHarness} from "./CensumBase.sol";
import {CensumRecorder} from "../src/CensumRecorder.sol";
import {MockToken, MockFeed, MockV3Pool, MockV2Pair} from "./mocks/Mocks.sol";

contract CensumRecorderTest is CensumBase {
    event Reading(address indexed pool, uint256 indexed seq, uint256 priceE8, uint256 quotePerUsdgE18, int256 feedAnswer, uint256 feedUpdatedAt, uint256 usdgDepth, uint32 twapSecs, address indexed recorder);

    // ------------------------------------------------------------------ basics

    function test_genesis() public view {
        assertEq(rec.poolCount(), 2);
        CensumRecorder.Route memory r = rec.route(address(pool));
        assertEq(uint8(r.kind), uint8(CensumRecorder.Kind.V3));
        assertFalse(r.usdgIsToken0);
        assertEq(r.quote, address(weth));
        assertEq(r.quoteDecimals, 18);
        assertEq(rec.USDG_DECIMALS(), 6);
        assertEq(rec.curator(), curator);
    }

    function test_v3Reading() public {
        uint256 p = rec.record(address(pool));
        // 1477.52 / 1474.8 = 1.00184...
        assertApproxEqRel(p, 1.00184e8, 0.0005e18);
        (uint64 at,, uint96 priceE8, uint32 count) = rec.last(address(pool));
        assertEq(at, block.timestamp);
        assertEq(priceE8, p);
        assertEq(count, 1);
        assertEq(rec.readings(), 1);
    }

    function test_peekEqualsRecord() public {
        (uint256 a,,,, uint256 depth) = rec.peek(address(pool));
        assertEq(depth, 680_000e6);
        assertEq(rec.record(address(pool)), a);
    }

    function test_v2NeedsCheckpointThenWindow() public {
        assertEq(rec.record(address(pair)), 0); // first call only sets the checkpoint
        (, uint64 at) = rec.checkpoint(address(pair));
        assertEq(at, block.timestamp);
        vm.warp(block.timestamp + 899);
        vm.expectRevert(abi.encodeWithSelector(CensumRecorder.WindowOpen.selector, uint256(at) + 900));
        rec.record(address(pair));
        vm.warp(block.timestamp + 1);
        uint256 p = rec.record(address(pair));
        // 131257/89 = 1474.8 USDG per WETH
        assertApproxEqRel(p, 1.00184e8, 0.0005e18);
    }

    function test_v2StaleCheckpointIsReplacedNotUsed() public {
        rec.record(address(pair));
        vm.warp(block.timestamp + 3 * 3600 + 1);
        ethUsd.set(1477_52000000, block.timestamp);
        assertEq(rec.record(address(pair)), 0);
        (, uint64 at) = rec.checkpoint(address(pair));
        assertEq(at, block.timestamp);
    }

    function test_v2UsesTimeWeightedPriceNotSpot() public {
        rec.record(address(pair));
        vm.warp(block.timestamp + 890);
        // a large one-block move just before the Reading barely changes the mean
        pair.sync(89e18, 262_514e6); // spot doubles
        vm.warp(block.timestamp + 10);
        ethUsd.set(1477_52000000, block.timestamp);
        uint256 p = rec.record(address(pair));
        // time-weighted WETH per USDG: (890/1474.8 + 10/2949.6) / 900 -> x 1477.52 = ~0.99628 (spot alone would say ~0.5009)
        assertApproxEqRel(p, 0.99628e8, 0.0005e18);
    }

    // ------------------------------------------------------------------ hostile: caller-chosen inputs

    function test_hostile_onlyRegisteredPools() public {
        MockV3Pool fake = new MockV3Pool(address(weth), address(usdg), 100, TICK + 10_000);
        vm.expectRevert(abi.encodeWithSelector(CensumRecorder.UnknownPool.selector, address(fake)));
        rec.record(address(fake));
    }

    function test_hostile_curatorCannotQueueNonCanonicalPool() public {
        // a pool that claims USDG/WETH but is not the factory's pool for that pair and fee
        MockV3Pool fake = new MockV3Pool(address(weth), address(usdg), 500, TICK);
        vm.prank(curator);
        vm.expectRevert(abi.encodeWithSelector(CensumRecorder.NotCanonical.selector, address(fake)));
        rec.queueRoute(address(fake), CensumRecorder.Kind.V3, address(ethUsd), 900, 90_000);
    }

    function test_hostile_curatorCannotQueuePoolWithoutUsdg() public {
        MockToken other = new MockToken(18);
        MockV3Pool p2 = new MockV3Pool(address(weth), address(other), 100, 0);
        f3.set(address(weth), address(other), 100, address(p2));
        vm.prank(curator);
        vm.expectRevert(abi.encodeWithSelector(CensumRecorder.NoUsdg.selector, address(p2)));
        rec.queueRoute(address(p2), CensumRecorder.Kind.V3, address(ethUsd), 900, 90_000);
    }

    function test_hostile_windowAndFeedAgeBounds() public {
        vm.startPrank(curator);
        vm.expectRevert(abi.encodeWithSelector(CensumRecorder.BadWindow.selector, uint32(60)));
        rec.queueRoute(address(pool), CensumRecorder.Kind.V3, address(ethUsd), 60, 90_000);
        vm.expectRevert(abi.encodeWithSelector(CensumRecorder.BadFeedAge.selector, uint32(30 days)));
        rec.queueRoute(address(pool), CensumRecorder.Kind.V3, address(ethUsd), 900, 30 days);
        vm.stopPrank();
    }

    function test_hostile_strangerCannotQueueOrCancel() public {
        vm.expectRevert(CensumRecorder.NotCurator.selector);
        rec.queueRoute(address(pool), CensumRecorder.Kind.V3, address(ethUsd), 600, 90_000);
        vm.prank(curator);
        bytes32 id = rec.queueRoute(address(pool), CensumRecorder.Kind.V3, address(ethUsd), 600, 90_000);
        vm.expectRevert(CensumRecorder.NotCurator.selector);
        rec.cancelRoute(id);
    }

    function test_timelock48h_thenAnyoneExecutes() public {
        vm.prank(curator);
        bytes32 id = rec.queueRoute(address(pool), CensumRecorder.Kind.V3, address(ethUsd), 600, 90_000);
        vm.warp(block.timestamp + 48 hours - 1);
        vm.expectRevert();
        rec.executeRoute(id);
        vm.warp(block.timestamp + 1);
        ethUsd.set(1477_52000000, block.timestamp);
        vm.prank(address(0xBEEF));
        rec.executeRoute(id);
        assertEq(rec.route(address(pool)).twapSecs, 600);
        assertEq(rec.poolCount(), 2, "a replaced route is not a second pool");
    }

    function test_queuedChangeExpires() public {
        vm.prank(curator);
        bytes32 id = rec.queueRoute(address(pool), CensumRecorder.Kind.V3, address(ethUsd), 600, 90_000);
        vm.warp(block.timestamp + 48 hours + 14 days + 1);
        vm.expectRevert();
        rec.executeRoute(id);
    }

    function test_curatorTwoStepAndRenounce() public {
        vm.prank(curator);
        rec.offerCurator(address(0xA11CE));
        vm.prank(address(0xA11CE));
        rec.acceptCurator();
        assertEq(rec.curator(), address(0xA11CE));
        vm.prank(address(0xA11CE));
        rec.renounceCurator();
        assertEq(rec.curator(), address(0));
        vm.expectRevert(CensumRecorder.NotCurator.selector);
        rec.queueRoute(address(pool), CensumRecorder.Kind.V3, address(ethUsd), 600, 90_000);
    }

    // ------------------------------------------------------------------ hostile: stale inputs

    function test_hostile_staleFeedRefused() public {
        ethUsd.set(1477_52000000, block.timestamp - 90_001);
        vm.expectRevert(abi.encodeWithSelector(CensumRecorder.StaleFeed.selector, block.timestamp - 90_001, uint256(90_000)));
        rec.record(address(pool));
        assertEq(rec.readings(), 0);
    }

    function test_hostile_feedFromFutureRefused() public {
        ethUsd.set(1477_52000000, block.timestamp + 1);
        vm.expectRevert(abi.encodeWithSelector(CensumRecorder.FeedFromFuture.selector, block.timestamp + 1));
        rec.record(address(pool));
    }

    function test_hostile_nonPositiveAnswerRefused() public {
        ethUsd.set(0, block.timestamp);
        vm.expectRevert(abi.encodeWithSelector(CensumRecorder.BadAnswer.selector, int256(0)));
        rec.record(address(pool));
    }

    function test_hostile_shortObservationHistoryRefused() public {
        pool.setOldest(block.timestamp - 100); // cardinality too short for a 900 s window
        vm.expectRevert(bytes("OLD"));
        rec.record(address(pool));
        assertEq(rec.readings(), 0);
    }

    function test_hostile_emptyV2PairRefused() public {
        MockV2Pair empty = new MockV2Pair(address(weth), address(usdg));
        f2.set(address(weth), address(usdg), address(empty));
        vm.prank(curator);
        bytes32 id = rec.queueRoute(address(empty), CensumRecorder.Kind.V2, address(ethUsd), 900, 90_000);
        vm.warp(block.timestamp + 48 hours);
        ethUsd.set(1477_52000000, block.timestamp);
        rec.executeRoute(id);
        vm.expectRevert(abi.encodeWithSelector(CensumRecorder.EmptyPool.selector, address(empty)));
        rec.record(address(empty));
    }

    function test_hostile_emptyV3PoolRefused() public {
        usdg.setBalance(address(pool), 0);
        vm.expectRevert(abi.encodeWithSelector(CensumRecorder.EmptyPool.selector, address(pool)));
        rec.record(address(pool));
    }

    function test_hostile_absurdPriceRefused() public {
        pool.setTick(TICK + 200_000); // USDG would be worth ~ $0.000002
        vm.warp(block.timestamp + 3600);
        ethUsd.set(1477_52000000, block.timestamp);
        vm.expectRevert();
        rec.record(address(pool));
    }

    // ------------------------------------------------------------------ hostile: gas-starved sub-calls

    function test_hostile_gasStarvedObserveRevertsWholeTx() public {
        pool.setBurn(400_000);
        // enough gas for the outer frame but not for the pool's observe(): the call must fail as a whole, never record "absent"
        (bool ok,) = address(rec).call{gas: 300_000}(abi.encodeCall(CensumRecorder.record, (address(pool))));
        assertFalse(ok);
        assertEq(rec.readings(), 0);
        (uint64 at,,,) = rec.last(address(pool));
        assertEq(at, 0);
        // with enough gas it records normally
        (ok,) = address(rec).call{gas: 2_000_000}(abi.encodeCall(CensumRecorder.record, (address(pool))));
        assertTrue(ok);
        assertEq(rec.readings(), 1);
    }

    function test_hostile_gasStarvedFeedRevertsWholeTx() public {
        ethUsd.setBurn(400_000);
        (bool ok,) = address(rec).call{gas: 300_000}(abi.encodeCall(CensumRecorder.record, (address(pool))));
        assertFalse(ok);
        assertEq(rec.readings(), 0);
    }

    function test_hostile_v2WindowCannotBeHeldOpen() public {
        rec.record(address(pair));
        (uint256 c0, uint64 a0) = rec.checkpoint(address(pair));
        address stranger = address(0xBEEF);
        // a stranger calling again and again inside the window cannot move the checkpoint forward
        for (uint256 i = 0; i < 5; i++) {
            vm.warp(block.timestamp + 150);
            vm.prank(stranger);
            vm.expectRevert(abi.encodeWithSelector(CensumRecorder.WindowOpen.selector, uint256(a0) + 900));
            rec.record(address(pair));
            (uint256 c, uint64 a) = rec.checkpoint(address(pair));
            assertEq(c, c0);
            assertEq(a, a0);
        }
        vm.warp(uint256(a0) + 900);
        ethUsd.set(1477_52000000, block.timestamp);
        assertGt(rec.record(address(pair)), 0); // the window passes on time and a reading is written
    }

    function test_hostile_gasStarvedV2CannotMoveCheckpoint() public {
        rec.record(address(pair));
        (uint256 c0, uint64 a0) = rec.checkpoint(address(pair));
        vm.warp(block.timestamp + 900);
        ethUsd.set(1477_52000000, block.timestamp);
        ethUsd.setBurn(400_000);
        (bool ok,) = address(rec).call{gas: 300_000}(abi.encodeCall(CensumRecorder.record, (address(pair))));
        assertFalse(ok);
        (uint256 c1, uint64 a1) = rec.checkpoint(address(pair));
        assertEq(c1, c0);
        assertEq(a1, a0);
    }

    // ------------------------------------------------------------------ hostile: rate window

    function test_hostile_minorRecordCannotBlockRealMove() public {
        rec.record(address(pool)); // the "minor" early record
        vm.warp(block.timestamp + 60);
        ethUsd.set(1477_52000000, block.timestamp);
        // a tiny change inside the window is refused
        vm.expectRevert(abi.encodeWithSelector(CensumRecorder.TooSoon.selector, block.timestamp - 60 + 600));
        rec.record(address(pool));
        // ETH/USD feed moves 1% (or the pool does): the new reading is accepted inside the window
        ethUsd.set(1462_74000000, block.timestamp);
        uint256 p = rec.record(address(pool));
        assertApproxEqRel(p, 0.99182e8, 0.0005e18);
        assertEq(rec.readings(), 2);
    }

    function test_hostile_poolMoveInsideWindowAccepted() public {
        rec.record(address(pool));
        pool.setTick(TICK - 100); // ~1% more USDG per WETH: USDG ~1% weaker
        vm.warp(block.timestamp + 300);
        ethUsd.set(1477_52000000, block.timestamp);
        // a 900 s mean over 300 s of the new tick moves ~0.33%: above 0.25%, accepted
        rec.record(address(pool));
        assertEq(rec.readings(), 2);
    }

    function test_afterGapAnyRecordAccepted() public {
        rec.record(address(pool));
        vm.warp(block.timestamp + 600);
        ethUsd.set(1477_52000000, block.timestamp);
        rec.record(address(pool));
        assertEq(rec.readings(), 2);
        assertEq(rec.nextAt(address(pool)), block.timestamp + 600);
    }

    function test_windowIsPerPoolNotPerCaller() public {
        vm.prank(address(1));
        rec.record(address(pool));
        vm.prank(address(2));
        vm.expectRevert();
        rec.record(address(pool));
    }

    function test_readingEventCarriesInputs() public {
        vm.expectEmit(true, true, true, false);
        emit Reading(address(pool), 1, 0, 0, 0, 0, 0, 0, address(this));
        rec.record(address(pool));
    }

    function test_maxPools() public {
        bytes32[] memory ids = new bytes32[](23);
        vm.startPrank(curator);
        for (uint256 i = 0; i < 23; i++) {
            MockToken t = new MockToken(18);
            MockV3Pool p = new MockV3Pool(address(t), address(usdg), 100, 0);
            f3.set(address(t), address(usdg), 100, address(p));
            ids[i] = rec.queueRoute(address(p), CensumRecorder.Kind.V3, address(ethUsd), 900, 90_000);
        }
        vm.stopPrank();
        vm.warp(block.timestamp + 48 hours);
        ethUsd.set(1477_52000000, block.timestamp);
        for (uint256 i = 0; i < 22; i++) rec.executeRoute(ids[i]);
        assertEq(rec.poolCount(), 24);
        vm.expectRevert(CensumRecorder.TooManyPools.selector);
        rec.executeRoute(ids[22]);
    }
}
