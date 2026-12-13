// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {CensumBase} from "./CensumBase.sol";
import {CensumRecorder} from "../src/CensumRecorder.sol";

contract CensumMathTest is CensumBase {
    /// ratio(t) * ratio(-t) == 2^256 within rounding.
    function testFuzz_ratioSymmetry(int256 t) public view {
        t = bound(t, -443636, 443636);
        uint256 a = rec.ratioQ128(t);
        uint256 b = rec.ratioQ128(-t);
        uint256 prod = rec.mulDiv(a, b, 1 << 128); // ~2^128
        assertApproxEqRel(prod, 1 << 128, 1e9); // 1e-9 relative
    }

    /// One tick is one basis point: ratio(t+1)/ratio(t) == 1.0001.
    function testFuzz_ratioStep(int256 t) public view {
        t = bound(t, -443635, 443634);
        uint256 a = rec.ratioQ128(t);
        uint256 b = rec.ratioQ128(t + 1);
        assertApproxEqRel(rec.mulDiv(b, 1e18, a), 1.0001e18, 1e6);
        assertGt(b, a);
    }

    function test_ratioKnownValues() public view {
        assertEq(rec.ratioQ128(0), 1 << 128);
        // 1.0001^-203358 = 1.4748...e-9
        assertApproxEqRel(rec.mulDiv(rec.ratioQ128(-203358), 1e27, 1 << 128), 1.47483e18, 0.0001e18);
        // 1.0001^276315 ~ 1.0e12 (an 18- vs 6-decimal stable pair at parity)
        assertApproxEqRel(rec.mulDiv(rec.ratioQ128(276315), 1, 1 << 128), 1.0e12, 0.01e18);
    }

    function test_tickOutOfRange() public {
        vm.expectRevert(abi.encodeWithSelector(CensumRecorder.TickOutOfRange.selector, int256(443637)));
        rec.ratioQ128(443637);
    }

    function testFuzz_mulDivMatchesSmall(uint128 x, uint128 y, uint128 d) public view {
        vm.assume(d > 0);
        assertEq(rec.mulDiv(x, y, d), uint256(x) * uint256(y) / d);
    }

    function testFuzz_mulDivFull(uint256 x, uint256 y) public view {
        x = bound(x, 1, type(uint256).max);
        y = bound(y, 1, type(uint256).max);
        // (x*y)/y == x through the 512-bit path
        assertEq(rec.mulDiv(x, y, y), x);
    }

    /// The v3 Reading of any tick equals ETH/USD divided by USDG-per-ETH from the same tick.
    function testFuzz_v3PriceFormula(int24 dt, int256 eth) public {
        dt = int24(bound(dt, -2000, 2000)); // within +-20% of the base tick
        eth = bound(eth, 500e8, 5000e8);
        pool.setTick(TICK + dt);
        vm.warp(block.timestamp + 3600);
        ethUsd.set(eth, block.timestamp);
        // expected: USDG per WETH (human) = 1.0001^tick * 1e12
        uint256 usdgPerEthE18 = rec.mulDiv(rec.ratioQ128(TICK + dt), 1e30, 1 << 128);
        uint256 want = uint256(eth) * 1e18 / usdgPerEthE18;
        if (want < 1e6 || want > 1e10) return;
        uint256 got = rec.record(address(pool));
        assertApproxEqRel(got, want, 1e12);
    }
}
