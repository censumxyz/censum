// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Test} from "forge-std/Test.sol";
import {CensumBase} from "./CensumBase.sol";
import {CensumRecorder} from "../src/CensumRecorder.sol";
import {MockFeed, MockV3Pool, MockV2Pair} from "./mocks/Mocks.sol";

contract CensumHandler is Test {
    CensumRecorder rec;
    MockFeed feed;
    MockV3Pool pool;
    MockV2Pair pair;
    uint256 public okReads;
    uint256 public lastSeenAt;
    bool public gapBroken;
    mapping(address => uint256) public lastPrice;

    constructor(CensumRecorder r, MockFeed f, MockV3Pool p, MockV2Pair q) { rec = r; feed = f; pool = p; pair = q; }

    function warp(uint256 s) external { vm.warp(block.timestamp + bound(s, 1, 2000)); }
    function moveFeed(int256 bps) external { bps = bound(bps, -300, 300); feed.set(feed.answer() * (10_000 + bps) / 10_000, block.timestamp); }
    function moveTick(int256 d) external { pool.setTick(int24(bound(d, -203558, -203158))); }
    function syncPair(uint256 r1) external { pair.sync(89e18, uint112(bound(r1, 100_000e6, 160_000e6))); }
    function record(bool v2, address who) external {
        address target = v2 ? address(pair) : address(pool);
        (uint64 prevAt,, uint96 prevPrice,) = rec.last(target);
        vm.prank(who);
        try rec.record(target) returns (uint256 p) {
            if (p == 0) return;
            okReads++;
            // an accepted Reading inside MIN_GAP must differ by at least MOVE_BPS
            if (prevAt != 0 && block.timestamp < prevAt + rec.MIN_GAP()) {
                uint256 diff = p > prevPrice ? p - prevPrice : prevPrice - p;
                if (diff * 10_000 < uint256(prevPrice) * rec.MOVE_BPS()) gapBroken = true;
            }
        } catch {}
    }
}

contract CensumInvariantTest is CensumBase {
    CensumHandler h;

    function setUp() public override {
        super.setUp();
        h = new CensumHandler(rec, ethUsd, pool, pair);
        targetContract(address(h));
    }

    function invariant_readingsCountMatches() public view {
        (,,, uint32 c1) = rec.last(address(pool));
        (,,, uint32 c2) = rec.last(address(pair));
        assertEq(rec.readings(), uint256(c1) + uint256(c2));
        assertEq(rec.readings(), h.okReads());
    }

    function invariant_gapRespected() public view {
        assertFalse(h.gapBroken());
    }

    function invariant_lastNeverInFuture() public view {
        (uint64 a,,,) = rec.last(address(pool));
        (uint64 b,,,) = rec.last(address(pair));
        assertLe(a, block.timestamp);
        assertLe(b, block.timestamp);
    }

    function invariant_poolListFixed() public view {
        assertEq(rec.poolCount(), 2);
    }
}
