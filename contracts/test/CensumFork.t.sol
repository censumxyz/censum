// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Test} from "forge-std/Test.sol";
import {CensumRecorder} from "../src/CensumRecorder.sol";

interface IFeedDesc {
    function description() external view returns (string memory);
    function latestRoundData() external view returns (uint80, int256, uint256, uint256, uint80);
}

/// Runs only with --fork-url pointing at Robinhood Chain (chain 4663); every address below was read from the chain (REVIEW.txt).
contract CensumForkTest is Test {
    address constant USDG = 0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168;
    address constant V3_FACTORY = 0x1f7d7550B1b028f7571E69A784071F0205FD2EfA;
    address constant V2_FACTORY = 0x8bcEaA40B9AcdfAedF85AdF4FF01F5Ad6517937f;
    address constant ETH_USD = 0x78F3556b67E17Df817D51Ef5a990cDaF09E8d3A9;
    address constant CBBTC_USD = 0x0009cD492adf8167f9eEBf1293556A673530a21a;
    address constant USDG_USD = 0x61B7e5650328764B076A108EFF5fa7282a1B9aD2;
    address constant V3_WETH_USDG_100 = 0x52e65B17fB6E5BA00Ed806f37Afcd2DaA50271Ca;
    address constant V3_WETH_USDG_500 = 0x69BfaF19C9f377BB306a89aEd9F6B07e2c1a8d9a;
    address constant V3_WETH_USDG_3000 = 0xa9188730Fe85Be88ad499D7d52B099e800fB0334;
    address constant V2_WETH_USDG = 0x8803c117ccae7B5146297876c2A25DF135141C4d;
    address constant V3_USDG_CBBTC_500 = 0x9664D869540E9D0a76f12C6623946C6D5d201e09;
    // A pool holding USDG against a token with no USD feed (USDG/UUSD 0.01%): canonical, but must not be routed through ETH/USD.
    address constant V3_USDG_UUSD_100 = 0xD8d602562902DDC5A253f894dB006e1F0091Ba31;

    CensumRecorder rec;

    modifier onFork() {
        if (block.chainid != 4663) {
            vm.skip(true);
            return;
        }
        _;
    }

    function setUp() public {
        if (block.chainid != 4663) return;
        rec = new CensumRecorder(USDG, V3_FACTORY, V2_FACTORY, address(this), genesis());
    }

    function genesis() internal pure returns (CensumRecorder.Genesis[] memory g) {
        g = new CensumRecorder.Genesis[](5);
        g[0] = CensumRecorder.Genesis(V3_WETH_USDG_100, CensumRecorder.Kind.V3, ETH_USD, 900, 90_000);
        g[1] = CensumRecorder.Genesis(V3_WETH_USDG_500, CensumRecorder.Kind.V3, ETH_USD, 900, 90_000);
        g[2] = CensumRecorder.Genesis(V3_WETH_USDG_3000, CensumRecorder.Kind.V3, ETH_USD, 900, 90_000);
        g[3] = CensumRecorder.Genesis(V2_WETH_USDG, CensumRecorder.Kind.V2, ETH_USD, 900, 90_000);
        g[4] = CensumRecorder.Genesis(V3_USDG_CBBTC_500, CensumRecorder.Kind.V3, CBBTC_USD, 900, 90_000);
    }

    function test_fork_feedsAreWhatTheySay() public onFork {
        assertEq(IFeedDesc(ETH_USD).description(), "ETH / USD");
        assertEq(IFeedDesc(CBBTC_USD).description(), "CBBTC / USD");
        assertEq(IFeedDesc(USDG_USD).description(), "USDG / USD");
    }

    function test_fork_genesisRoutes() public onFork {
        assertEq(rec.poolCount(), 5);
        assertEq(rec.USDG_DECIMALS(), 6);
        assertFalse(rec.route(V3_WETH_USDG_100).usdgIsToken0);
        assertTrue(rec.route(V3_USDG_CBBTC_500).usdgIsToken0);
        assertEq(rec.route(V3_USDG_CBBTC_500).quoteDecimals, 8);
    }

    /// Every v3 route reads within 2% of Chainlink's own USDG / USD answer (both are real readings, not a test of the peg).
    function test_fork_v3ReadingsNearReference() public onFork {
        (, int256 ref,,,) = IFeedDesc(USDG_USD).latestRoundData();
        address[4] memory v3 = [V3_WETH_USDG_100, V3_WETH_USDG_500, V3_WETH_USDG_3000, V3_USDG_CBBTC_500];
        for (uint256 i = 0; i < 4; i++) {
            uint256 g0 = gasleft();
            uint256 p = rec.record(v3[i]);
            emit log_named_uint("record gas", g0 - gasleft());
            emit log_named_uint("priceE8", p);
            assertApproxEqRel(p, uint256(ref), 0.02e18);
        }
        assertEq(rec.readings(), 4);
    }

    function test_fork_v2CheckpointThenReading() public onFork {
        assertEq(rec.record(V2_WETH_USDG), 0);
        vm.warp(block.timestamp + 900);
        // the feed's own age keeps counting in a warped fork; stay inside its 25 h limit
        uint256 p = rec.record(V2_WETH_USDG);
        (, int256 ref,,,) = IFeedDesc(USDG_USD).latestRoundData();
        assertApproxEqRel(p, uint256(ref), 0.02e18);
    }

    function test_fork_rateWindow() public onFork {
        rec.record(V3_WETH_USDG_100);
        vm.expectRevert();
        rec.record(V3_WETH_USDG_100);
        vm.warp(block.timestamp + 600);
        rec.record(V3_WETH_USDG_100);
    }

    function test_fork_wrongKindOrNoCodeRefused() public onFork {
        // No code at the address.
        vm.expectRevert(abi.encodeWithSelector(CensumRecorder.NotCanonical.selector, address(0xdead)));
        rec.queueRoute(address(0xdead), CensumRecorder.Kind.V3, ETH_USD, 900, 90_000);
        // The v2 pair offered as a v3 pool: it has no fee(), so the queue reverts instead of reading it as something else.
        vm.expectRevert();
        rec.queueRoute(V2_WETH_USDG, CensumRecorder.Kind.V3, ETH_USD, 900, 90_000);
        // A v3 pool offered as a v2 pair: the v2 factory does not know it.
        vm.expectRevert(abi.encodeWithSelector(CensumRecorder.NotCanonical.selector, V3_WETH_USDG_100));
        rec.queueRoute(V3_WETH_USDG_100, CensumRecorder.Kind.V2, ETH_USD, 900, 90_000);
        // USDG/UUSD is canonical and holds USDG; UUSD has no Chainlink USD feed here, so the board never routes it (curator rule,
        // stated on /pools: the contract cannot read what a feed prices).
        assertEq(rec.route(V3_USDG_UUSD_100).feed, address(0));
    }

    function test_fork_deployGas() public onFork {
        uint256 g0 = gasleft();
        new CensumRecorder(USDG, V3_FACTORY, V2_FACTORY, address(this), genesis());
        emit log_named_uint("deploy gas (in-test, excludes intrinsic + calldata)", g0 - gasleft());
    }
}
