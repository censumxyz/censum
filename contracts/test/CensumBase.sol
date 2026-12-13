// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Test} from "forge-std/Test.sol";
import {CensumRecorder} from "../src/CensumRecorder.sol";
import {MockToken, MockFeed, MockV3Pool, MockV3Factory, MockV2Pair, MockV2Factory} from "./mocks/Mocks.sol";

contract CensumHarness is CensumRecorder {
    constructor(address u, address f3, address f2, address c, Genesis[] memory g) CensumRecorder(u, f3, f2, c, g) {}
    function ratioQ128(int256 t) external pure returns (uint256) { return _ratioQ128(t); }
    function mulDiv(uint256 x, uint256 y, uint256 d) external pure returns (uint256) { return _mulDiv(x, y, d); }
}

abstract contract CensumBase is Test {
    MockToken usdg;
    MockToken weth;
    MockFeed ethUsd;
    MockV3Factory f3;
    MockV2Factory f2;
    MockV3Pool pool; // WETH(token0)/USDG(token1), like the real pools on Robinhood Chain
    MockV2Pair pair;
    CensumHarness rec;
    address curator = address(0xC0FFEE);

    // tick where 1 WETH = ~1474.8 USDG (raw): ln(1474.8e6/1e18)/ln(1.0001) = -203358
    int24 constant TICK = -203358;

    function setUp() public virtual {
        vm.warp(1_797_000_000);
        usdg = new MockToken(6);
        weth = new MockToken(18);
        ethUsd = new MockFeed(8, 1477_52000000);
        f3 = new MockV3Factory();
        f2 = new MockV2Factory();
        // token0 must sort lower: token order is not fixed by creation; pools carry explicit order
        pool = new MockV3Pool(address(weth), address(usdg), 100, TICK);
        f3.set(address(weth), address(usdg), 100, address(pool));
        pair = new MockV2Pair(address(weth), address(usdg));
        f2.set(address(weth), address(usdg), address(pair));
        usdg.setBalance(address(pool), 680_000e6);
        usdg.setBalance(address(pair), 132_000e6);
        pair.sync(89e18, 131_257e6); // ~1474.8 USDG per WETH
        CensumRecorder.Genesis[] memory g = new CensumRecorder.Genesis[](2);
        g[0] = CensumRecorder.Genesis(address(pool), CensumRecorder.Kind.V3, address(ethUsd), 900, 90_000);
        g[1] = CensumRecorder.Genesis(address(pair), CensumRecorder.Kind.V2, address(ethUsd), 900, 90_000);
        rec = new CensumHarness(address(usdg), address(f3), address(f2), curator, g);
        vm.warp(block.timestamp + 3600);
        ethUsd.set(1477_52000000, block.timestamp);
    }
}
