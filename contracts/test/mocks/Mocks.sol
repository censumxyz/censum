// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

contract MockToken {
    uint8 public decimals;
    mapping(address => uint256) public balanceOf;
    constructor(uint8 d) { decimals = d; }
    function setBalance(address a, uint256 v) external { balanceOf[a] = v; }
}

contract MockFeed {
    uint8 public decimals;
    int256 public answer;
    uint256 public updatedAt;
    uint80 public round = 1;
    uint256 public burn; // gas to burn on read (gas-starvation tests)
    constructor(uint8 d, int256 a) { decimals = d; answer = a; updatedAt = block.timestamp; }
    function set(int256 a, uint256 u) external { answer = a; updatedAt = u; round++; }
    function setBurn(uint256 b) external { burn = b; }
    function latestRoundData() external view returns (uint80, int256, uint256, uint256, uint80) {
        uint256 g = gasleft();
        while (g - gasleft() < burn) {}
        return (round, answer, updatedAt, updatedAt, round);
    }
}

/// Uniswap v3 pool stand-in: a constant tick since `since`, with tickCumulative = tick * (t - since) + base.
contract MockV3Pool {
    address public token0;
    address public token1;
    uint24 public fee;
    int24 public tick;
    int56 public base;
    uint256 public since;
    uint256 public oldest; // observe() reverts "OLD" for a target older than this
    uint256 public burn;
    constructor(address t0, address t1, uint24 f, int24 t) { token0 = t0; token1 = t1; fee = f; tick = t; since = block.timestamp; oldest = 0; }
    function setTick(int24 t) external { base = _cum(block.timestamp); tick = t; since = block.timestamp; }
    function setOldest(uint256 o) external { oldest = o; }
    function setBurn(uint256 b) external { burn = b; }
    function _cum(uint256 t) internal view returns (int56) { return base + int56(tick) * int56(int256(t - since)); }
    function observe(uint32[] calldata ago) external view returns (int56[] memory c, uint160[] memory s) {
        uint256 g = gasleft();
        while (g - gasleft() < burn) {}
        c = new int56[](ago.length);
        s = new uint160[](ago.length);
        for (uint256 i = 0; i < ago.length; i++) {
            uint256 t = block.timestamp - ago[i];
            require(t >= oldest, "OLD");
            // before `since` the previous tick applied; tests only move the tick forward, so use a linear model
            c[i] = t >= since ? _cum(t) : base - int56(tick) * int56(int256(since - t));
        }
    }
}

contract MockV3Factory {
    mapping(bytes32 => address) public pools;
    function set(address a, address b, uint24 f, address p) external { pools[keccak256(abi.encode(a, b, f))] = p; pools[keccak256(abi.encode(b, a, f))] = p; }
    function getPool(address a, address b, uint24 f) external view returns (address) { return pools[keccak256(abi.encode(a, b, f))]; }
}

/// Uniswap v2 pair stand-in with real cumulative-price bookkeeping.
contract MockV2Pair {
    address public token0;
    address public token1;
    uint112 internal r0;
    uint112 internal r1;
    uint32 internal tsLast;
    uint256 public price0CumulativeLast;
    uint256 public price1CumulativeLast;
    constructor(address t0, address t1) { token0 = t0; token1 = t1; }
    function sync(uint112 a, uint112 b) external {
        uint32 nowTs = uint32(block.timestamp);
        unchecked {
            uint32 el = nowTs - tsLast;
            if (el > 0 && r0 != 0 && r1 != 0) {
                price0CumulativeLast += ((uint256(r1) << 112) / r0) * el;
                price1CumulativeLast += ((uint256(r0) << 112) / r1) * el;
            }
        }
        r0 = a; r1 = b; tsLast = nowTs;
    }
    function getReserves() external view returns (uint112, uint112, uint32) { return (r0, r1, tsLast); }
}

contract MockV2Factory {
    mapping(bytes32 => address) public pairs;
    function set(address a, address b, address p) external { pairs[keccak256(abi.encode(a, b))] = p; pairs[keccak256(abi.encode(b, a))] = p; }
    function getPair(address a, address b) external view returns (address) { return pairs[keccak256(abi.encode(a, b))]; }
}
