// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

/// @dev Uniswap v3 pool reads used by the recorder.
interface ICensumV3Pool {
    function token0() external view returns (address);
    function token1() external view returns (address);
    function fee() external view returns (uint24);
    function observe(uint32[] calldata secondsAgos)
        external
        view
        returns (int56[] memory tickCumulatives, uint160[] memory secondsPerLiquidityCumulativeX128s);
}

/// @dev Uniswap v2 pair reads used by the recorder.
interface ICensumV2Pair {
    function token0() external view returns (address);
    function token1() external view returns (address);
    function getReserves() external view returns (uint112 reserve0, uint112 reserve1, uint32 blockTimestampLast);
    function price0CumulativeLast() external view returns (uint256);
    function price1CumulativeLast() external view returns (uint256);
}

interface ICensumV3Factory {
    function getPool(address tokenA, address tokenB, uint24 fee) external view returns (address);
}

interface ICensumV2Factory {
    function getPair(address tokenA, address tokenB) external view returns (address);
}

/// @dev Chainlink aggregator proxy (AggregatorV3Interface subset).
interface ICensumFeed {
    function decimals() external view returns (uint8);
    function latestRoundData()
        external
        view
        returns (uint80 roundId, int256 answer, uint256 startedAt, uint256 updatedAt, uint80 answeredInRound);
}

interface ICensumToken {
    function decimals() external view returns (uint8);
    function balanceOf(address) external view returns (uint256);
}

/**
 * @title CensumRecorder
 * @notice Writes what one USDG buys in a registered Robinhood Chain pool, in US dollars, as an on-chain Reading.
 *
 * The price is computed here, from inputs no caller chooses:
 *  - a Uniswap v3 pool: the time-weighted mean tick from observe() over the pool's fixed window;
 *  - a Uniswap v2 pair: the time-weighted price between the pair's stored checkpoint and now (cumulative prices);
 *  - times the Chainlink USD feed of the other token (ETH / USD for WETH, CBBTC / USD for cbBTC, a stablecoin feed for a
 *    stablecoin), whose age is checked against the route's maximum.
 *
 * Anyone may call record(pool). Nothing is skipped silently: if a pool, a pair or a feed call fails (including for lack of
 * gas), the whole transaction reverts and nothing is written. One Reading per pool per MIN_GAP seconds, except when the new
 * price differs from the last Reading by at least MOVE_BPS, so an early minor Reading cannot hold back a real move.
 *
 * Roles: the curator can only queue and cancel route changes (add a canonical Uniswap pool that holds USDG, or replace a
 * route's feed/window); a queued change is public for TIMELOCK seconds and then anyone may execute it. The curator cannot
 * write, edit or delete Readings, cannot remove a pool, cannot pause, and holds no funds. There is no upgrade path and no fee.
 *
 * Window rules use block.timestamp: on this chain (Arbitrum Nitro) block.number is the parent chain's block number.
 */
contract CensumRecorder {
    // ------------------------------------------------------------------ parameters (fixed before deploy)

    /// @notice Minimum seconds between two Readings of one pool, unless the price moved by MOVE_BPS.
    uint256 public constant MIN_GAP = 600;
    /// @notice A Reading inside MIN_GAP is accepted when it differs from the last one by at least this many basis points.
    uint256 public constant MOVE_BPS = 25;
    /// @notice Delay between queueing a route change and executing it.
    uint256 public constant TIMELOCK = 48 hours;
    /// @notice A queued change not executed within this time after it is ready expires.
    uint256 public constant GRACE = 14 days;
    /// @notice Bounds for a route's averaging window (v3 observe span; v2 minimum checkpoint span).
    uint32 public constant MIN_TWAP = 300;
    uint32 public constant MAX_TWAP = 3600;
    /// @notice A v2 checkpoint older than this is replaced instead of being used for a Reading.
    uint32 public constant V2_MAX_SPAN = 3 * 3600;
    /// @notice Bounds for a route's maximum feed age.
    uint32 public constant MIN_FEED_AGE = 600;
    uint32 public constant MAX_FEED_AGE = 2 days;
    /// @notice Most pools the recorder will ever hold (keeps a full board read bounded).
    uint256 public constant MAX_POOLS = 24;
    /// @notice Readings outside these bounds (in USD, 8 decimals) revert as a misconfigured route.
    uint256 public constant MIN_PRICE_E8 = 1e6; // $0.01
    uint256 public constant MAX_PRICE_E8 = 1e10; // $100
    /// @notice Largest |mean tick| converted (1.0001^443636 is about 1.8e19).
    int256 internal constant MAX_TICK = 443636;

    // ------------------------------------------------------------------ immutables

    address public immutable USDG;
    uint8 public immutable USDG_DECIMALS;
    address public immutable V3_FACTORY;
    address public immutable V2_FACTORY;

    // ------------------------------------------------------------------ state

    enum Kind {
        None,
        V3,
        V2
    }

    struct Route {
        Kind kind;
        bool usdgIsToken0;
        uint8 quoteDecimals;
        uint8 feedDecimals;
        uint32 twapSecs;
        uint32 maxFeedAge;
        address quote;
        address feed;
    }

    struct Last {
        uint64 at; // block.timestamp of the last Reading
        uint64 feedUpdatedAt; // the feed round used by it
        uint96 priceE8; // USDG in USD, 8 decimals
        uint32 count; // Readings written for this pool
    }

    struct Checkpoint {
        uint256 cumulative; // cumulative price of the quote side in USDG terms (see _v2Cumulative)
        uint64 at;
    }

    struct Change {
        address pool;
        Kind kind;
        address feed;
        uint32 twapSecs;
        uint32 maxFeedAge;
        uint64 eta;
    }

    address public curator;
    address public pendingCurator;

    mapping(address pool => Route) internal _routes;
    mapping(address pool => Last) public last;
    mapping(address pool => Checkpoint) public checkpoint;
    address[] internal _pools;
    /// @notice Total Readings written.
    uint256 public readings;

    mapping(bytes32 id => Change) public changes;

    // ------------------------------------------------------------------ events

    event Reading(
        address indexed pool,
        uint256 indexed seq,
        uint256 priceE8,
        uint256 quotePerUsdgE18,
        int256 feedAnswer,
        uint256 feedUpdatedAt,
        uint256 usdgDepth,
        uint32 twapSecs,
        address indexed recorder
    );
    event CheckpointSet(address indexed pool, uint256 cumulative, uint64 at, address indexed by);
    event RouteSet(address indexed pool, Kind kind, address quote, address feed, uint32 twapSecs, uint32 maxFeedAge);
    event ChangeQueued(bytes32 indexed id, address indexed pool, Kind kind, address feed, uint32 twapSecs, uint32 maxFeedAge, uint64 eta);
    event ChangeCancelled(bytes32 indexed id);
    event ChangeExecuted(bytes32 indexed id, address indexed by);
    event CuratorOffered(address indexed to);
    event CuratorChanged(address indexed from, address indexed to);

    // ------------------------------------------------------------------ errors

    error NotCurator();
    error UnknownPool(address pool);
    error NotCanonical(address pool);
    error NoUsdg(address pool);
    error BadWindow(uint32 twapSecs);
    error BadFeedAge(uint32 maxFeedAge);
    error BadFeed(address feed);
    error BadDecimals();
    error TooManyPools();
    error StaleFeed(uint256 updatedAt, uint256 maxAge);
    error FeedFromFuture(uint256 updatedAt);
    error BadAnswer(int256 answer);
    error EmptyPool(address pool);
    error TickOutOfRange(int256 tick);
    error PriceOutOfBounds(uint256 priceE8);
    error TooSoon(uint256 nextAt);
    error WindowOpen(uint256 readyAt);
    error ChangeUnknown(bytes32 id);
    error ChangeNotReady(uint64 eta);
    error ChangeExpired(uint64 eta);
    error ChangeExists(bytes32 id);

    struct Genesis {
        address pool;
        Kind kind;
        address feed;
        uint32 twapSecs;
        uint32 maxFeedAge;
    }

    constructor(address usdg, address v3Factory, address v2Factory, address curator_, Genesis[] memory genesis) {
        USDG = usdg;
        V3_FACTORY = v3Factory;
        V2_FACTORY = v2Factory;
        uint8 d = ICensumToken(usdg).decimals();
        if (d > 18) revert BadDecimals();
        USDG_DECIMALS = d;
        curator = curator_;
        emit CuratorChanged(address(0), curator_);
        for (uint256 i = 0; i < genesis.length; i++) {
            Genesis memory g = genesis[i];
            _setRoute(g.pool, _buildRoute(g.pool, g.kind, g.feed, g.twapSecs, g.maxFeedAge));
        }
    }

    // ------------------------------------------------------------------ record

    /**
     * @notice Computes and writes the Reading of one registered pool. Returns the USDG price in USD (8 decimals), or 0 when a
     * v2 pair only had its checkpoint (re)set (no Reading is possible until the pair's window has passed).
     */
    function record(address pool) external returns (uint256 priceE8) {
        Route memory r = _routes[pool];
        if (r.kind == Kind.None) revert UnknownPool(pool);

        (int256 answer, uint256 updatedAt) = _feed(r);

        uint256 quotePerUsdgE18;
        if (r.kind == Kind.V3) {
            quotePerUsdgE18 = _v3QuotePerUsdg(pool, r);
        } else {
            bool ready;
            (ready, quotePerUsdgE18) = _v2QuotePerUsdg(pool, r);
            if (!ready) return 0;
        }

        priceE8 = _mulDiv(quotePerUsdgE18, uint256(answer), 10 ** (uint256(r.feedDecimals) + 10));
        if (priceE8 < MIN_PRICE_E8 || priceE8 > MAX_PRICE_E8) revert PriceOutOfBounds(priceE8);

        uint256 depth = ICensumToken(USDG).balanceOf(pool);
        if (depth == 0) revert EmptyPool(pool);

        Last memory l = last[pool];
        if (l.at != 0 && block.timestamp < uint256(l.at) + MIN_GAP) {
            uint256 prev = l.priceE8;
            uint256 diff = priceE8 > prev ? priceE8 - prev : prev - priceE8;
            if (diff * 10_000 < prev * MOVE_BPS) revert TooSoon(uint256(l.at) + MIN_GAP);
        }

        uint256 seq = ++readings;
        last[pool] = Last({
            at: uint64(block.timestamp),
            feedUpdatedAt: uint64(updatedAt),
            priceE8: uint96(priceE8),
            count: l.count + 1
        });
        emit Reading(pool, seq, priceE8, quotePerUsdgE18, answer, updatedAt, depth, r.twapSecs, msg.sender);
    }

    /// @notice What record(pool) would write now, without writing it (reverts for the same reasons record would).
    function peek(address pool)
        external
        view
        returns (uint256 priceE8, uint256 quotePerUsdgE18, int256 feedAnswer, uint256 feedUpdatedAt, uint256 usdgDepth)
    {
        Route memory r = _routes[pool];
        if (r.kind != Kind.V3) revert UnknownPool(pool); // v2 needs a stored checkpoint: read it with record()
        (feedAnswer, feedUpdatedAt) = _feed(r);
        quotePerUsdgE18 = _v3QuotePerUsdg(pool, r);
        priceE8 = _mulDiv(quotePerUsdgE18, uint256(feedAnswer), 10 ** (uint256(r.feedDecimals) + 10));
        usdgDepth = ICensumToken(USDG).balanceOf(pool);
    }

    // ------------------------------------------------------------------ views

    function route(address pool) external view returns (Route memory) {
        return _routes[pool];
    }

    function pools() external view returns (address[] memory) {
        return _pools;
    }

    function poolCount() external view returns (uint256) {
        return _pools.length;
    }

    /// @notice Seconds-based time at which record(pool) is accepted without a MOVE_BPS change (0 = now).
    function nextAt(address pool) external view returns (uint256) {
        uint256 a = last[pool].at;
        return a == 0 || block.timestamp >= a + MIN_GAP ? 0 : a + MIN_GAP;
    }

    function changeId(address pool, Kind kind, address feed, uint32 twapSecs, uint32 maxFeedAge) public pure returns (bytes32) {
        return keccak256(abi.encode(pool, kind, feed, twapSecs, maxFeedAge));
    }

    // ------------------------------------------------------------------ route changes (timelocked)

    /// @notice Curator: queue adding a pool (or replacing an existing pool's route). Public for TIMELOCK before anyone may execute.
    function queueRoute(address pool, Kind kind, address feed, uint32 twapSecs, uint32 maxFeedAge) external returns (bytes32 id) {
        if (msg.sender != curator) revert NotCurator();
        _buildRoute(pool, kind, feed, twapSecs, maxFeedAge); // validates now; validated again on execute
        id = changeId(pool, kind, feed, twapSecs, maxFeedAge);
        if (changes[id].eta != 0) revert ChangeExists(id);
        uint64 eta = uint64(block.timestamp + TIMELOCK);
        changes[id] = Change(pool, kind, feed, twapSecs, maxFeedAge, eta);
        emit ChangeQueued(id, pool, kind, feed, twapSecs, maxFeedAge, eta);
    }

    function cancelRoute(bytes32 id) external {
        if (msg.sender != curator) revert NotCurator();
        if (changes[id].eta == 0) revert ChangeUnknown(id);
        delete changes[id];
        emit ChangeCancelled(id);
    }

    /// @notice Anyone: apply a queued change once its delay has passed.
    function executeRoute(bytes32 id) external {
        Change memory c = changes[id];
        if (c.eta == 0) revert ChangeUnknown(id);
        if (block.timestamp < c.eta) revert ChangeNotReady(c.eta);
        if (block.timestamp > uint256(c.eta) + GRACE) revert ChangeExpired(c.eta);
        delete changes[id];
        _setRoute(c.pool, _buildRoute(c.pool, c.kind, c.feed, c.twapSecs, c.maxFeedAge));
        emit ChangeExecuted(id, msg.sender);
    }

    function offerCurator(address to) external {
        if (msg.sender != curator) revert NotCurator();
        pendingCurator = to;
        emit CuratorOffered(to);
    }

    function acceptCurator() external {
        if (msg.sender != pendingCurator) revert NotCurator();
        emit CuratorChanged(curator, msg.sender);
        curator = msg.sender;
        pendingCurator = address(0);
    }

    /// @notice Curator gives the role up for good: the pool list is then fixed forever.
    function renounceCurator() external {
        if (msg.sender != curator) revert NotCurator();
        emit CuratorChanged(curator, address(0));
        curator = address(0);
        pendingCurator = address(0);
    }

    // ------------------------------------------------------------------ internals

    function _buildRoute(address pool, Kind kind, address feed, uint32 twapSecs, uint32 maxFeedAge)
        internal
        view
        returns (Route memory r)
    {
        if (twapSecs < MIN_TWAP || twapSecs > MAX_TWAP) revert BadWindow(twapSecs);
        if (maxFeedAge < MIN_FEED_AGE || maxFeedAge > MAX_FEED_AGE) revert BadFeedAge(maxFeedAge);
        if (pool.code.length == 0) revert NotCanonical(pool);
        address t0;
        address t1;
        if (kind == Kind.V3) {
            t0 = ICensumV3Pool(pool).token0();
            t1 = ICensumV3Pool(pool).token1();
            if (ICensumV3Factory(V3_FACTORY).getPool(t0, t1, ICensumV3Pool(pool).fee()) != pool) revert NotCanonical(pool);
        } else if (kind == Kind.V2) {
            t0 = ICensumV2Pair(pool).token0();
            t1 = ICensumV2Pair(pool).token1();
            if (ICensumV2Factory(V2_FACTORY).getPair(t0, t1) != pool) revert NotCanonical(pool);
        } else {
            revert NotCanonical(pool);
        }
        if (t0 != USDG && t1 != USDG) revert NoUsdg(pool);
        r.kind = kind;
        r.usdgIsToken0 = t0 == USDG;
        r.quote = r.usdgIsToken0 ? t1 : t0;
        uint8 qd = ICensumToken(r.quote).decimals();
        if (qd > 30) revert BadDecimals();
        r.quoteDecimals = qd;
        if (feed.code.length == 0) revert BadFeed(feed);
        uint8 fd = ICensumFeed(feed).decimals();
        if (fd > 18) revert BadDecimals();
        r.feedDecimals = fd;
        r.feed = feed;
        r.twapSecs = twapSecs;
        r.maxFeedAge = maxFeedAge;
        (, int256 answer,,,) = ICensumFeed(feed).latestRoundData();
        if (answer <= 0) revert BadFeed(feed);
    }

    function _setRoute(address pool, Route memory r) internal {
        if (_routes[pool].kind == Kind.None) {
            if (_pools.length >= MAX_POOLS) revert TooManyPools();
            _pools.push(pool);
        }
        _routes[pool] = r;
        delete checkpoint[pool]; // a replaced route starts a fresh v2 window
        emit RouteSet(pool, r.kind, r.quote, r.feed, r.twapSecs, r.maxFeedAge);
    }

    function _feed(Route memory r) internal view returns (int256 answer, uint256 updatedAt) {
        (, answer,, updatedAt,) = ICensumFeed(r.feed).latestRoundData();
        if (answer <= 0) revert BadAnswer(answer);
        if (updatedAt == 0 || updatedAt > block.timestamp) revert FeedFromFuture(updatedAt);
        if (block.timestamp - updatedAt > r.maxFeedAge) revert StaleFeed(updatedAt, r.maxFeedAge);
    }

    /// @dev Quote tokens (human units) bought by one USDG, 18 decimals, from the pool's time-weighted mean tick.
    function _v3QuotePerUsdg(address pool, Route memory r) internal view returns (uint256) {
        uint32[] memory ago = new uint32[](2);
        ago[0] = r.twapSecs;
        // ago[1] = 0 (now)
        (int56[] memory cum,) = ICensumV3Pool(pool).observe(ago); // reverts ("OLD") when the pool's history is too short
        int256 delta = int256(cum[1]) - int256(cum[0]);
        int256 secs = int256(uint256(r.twapSecs));
        int256 tick = delta / secs;
        if (delta < 0 && delta % secs != 0) tick--; // round toward negative infinity
        // 1.0001^tick = token1 raw units per token0 raw unit (Q128)
        uint256 p = _ratioQ128(tick);
        uint256 quoteRawPerUsdgRawQ128 = r.usdgIsToken0 ? p : _mulDiv(1 << 128, 1 << 128, p);
        return _toHumanE18(quoteRawPerUsdgRawQ128, 128, r);
    }

    /**
     * @dev v2: a Reading is the mean price between the stored checkpoint and now. Without a checkpoint, or with one older than
     * V2_MAX_SPAN, the checkpoint is (re)set and no Reading is written. A checkpoint younger than twapSecs reverts WindowOpen.
     * The checkpoint is only replaced by a Reading or when stale, so no caller can keep a pair from being read.
     */
    function _v2QuotePerUsdg(address pool, Route memory r) internal returns (bool ready, uint256 quotePerUsdgE18) {
        uint256 cumNow = _v2Cumulative(pool, r.usdgIsToken0);
        Checkpoint memory c = checkpoint[pool];
        uint256 span = block.timestamp - uint256(c.at);
        if (c.at == 0 || span > V2_MAX_SPAN) {
            checkpoint[pool] = Checkpoint(cumNow, uint64(block.timestamp));
            emit CheckpointSet(pool, cumNow, uint64(block.timestamp), msg.sender);
            return (false, 0);
        }
        if (span < r.twapSecs) revert WindowOpen(uint256(c.at) + r.twapSecs);
        uint256 avgQ112;
        unchecked {
            avgQ112 = (cumNow - c.cumulative) / span; // cumulative prices wrap by design
        }
        if (avgQ112 == 0) revert EmptyPool(pool);
        checkpoint[pool] = Checkpoint(cumNow, uint64(block.timestamp));
        return (true, _toHumanE18(avgQ112, 112, r)); // UQ112x112
    }

    /// @dev Current cumulative price "quote raw units per USDG raw unit" (UQ112x112 times seconds), extended to this second.
    function _v2Cumulative(address pool, bool usdgIsToken0) internal view returns (uint256 cum) {
        (uint112 r0, uint112 r1, uint32 tsLast) = ICensumV2Pair(pool).getReserves();
        if (r0 == 0 || r1 == 0) revert EmptyPool(pool);
        // price0 = reserve1/reserve0 (token1 per token0); we need quote per USDG:
        //   USDG is token0 -> quote is token1 -> price0; USDG is token1 -> price1.
        cum = usdgIsToken0 ? ICensumV2Pair(pool).price0CumulativeLast() : ICensumV2Pair(pool).price1CumulativeLast();
        uint32 nowTs = uint32(block.timestamp);
        if (tsLast != nowTs) {
            unchecked {
                uint32 elapsed = nowTs - tsLast;
                uint256 spot = usdgIsToken0 ? (uint256(r1) << 112) / r0 : (uint256(r0) << 112) / r1;
                cum += spot * elapsed;
            }
        }
    }

    /// @dev Quote human units per USDG human unit, 18 decimals, from a raw ratio in fixed point with `bits` fraction bits.
    function _toHumanE18(uint256 quoteRawPerUsdgRaw, uint256 bits, Route memory r) internal view returns (uint256) {
        // human ratio = raw ratio * 10^usdgDecimals / 10^quoteDecimals (quoteDecimals <= 30 keeps the divisor in range)
        return _mulDiv(quoteRawPerUsdgRaw, 10 ** (18 + uint256(USDG_DECIMALS)), (uint256(1) << bits) * 10 ** uint256(r.quoteDecimals));
    }

    // ------------------------------------------------------------------ math

    /// @dev 2^128 * 1.0001^tick for |tick| <= MAX_TICK.
    function _ratioQ128(int256 tick) internal pure returns (uint256 ratio) {
        if (tick > MAX_TICK || tick < -MAX_TICK) revert TickOutOfRange(tick);
        uint256 a = uint256(tick < 0 ? -tick : tick);
        ratio = 1 << 128;
        // c_i = floor(2^128 / 1.0001^(2^i)), computed with 120-digit decimal arithmetic.
        if (a & 0x1 != 0) ratio = (ratio * 0xfff97272373d413259a46990580e2139) >> 128;
        if (a & 0x2 != 0) ratio = (ratio * 0xfff2e50f5f656932ef12357cf3c7fdcb) >> 128;
        if (a & 0x4 != 0) ratio = (ratio * 0xffe5caca7e10e4e61c3624eaa0941ccf) >> 128;
        if (a & 0x8 != 0) ratio = (ratio * 0xffcb9843d60f6159c9db58835c926643) >> 128;
        if (a & 0x10 != 0) ratio = (ratio * 0xff973b41fa98c081472e6896dfb254bf) >> 128;
        if (a & 0x20 != 0) ratio = (ratio * 0xff2ea16466c96a3843ec78b326b52860) >> 128;
        if (a & 0x40 != 0) ratio = (ratio * 0xfe5dee046a99a2a811c461f1969c3052) >> 128;
        if (a & 0x80 != 0) ratio = (ratio * 0xfcbe86c7900a88aedcffc83b479aa3a3) >> 128;
        if (a & 0x100 != 0) ratio = (ratio * 0xf987a7253ac413176f2b074cf7815e53) >> 128;
        if (a & 0x200 != 0) ratio = (ratio * 0xf3392b0822b70005940c7a398e4b70f2) >> 128;
        if (a & 0x400 != 0) ratio = (ratio * 0xe7159475a2c29b7443b29c7fa6e889d8) >> 128;
        if (a & 0x800 != 0) ratio = (ratio * 0xd097f3bdfd2022b8845ad8f792aa5825) >> 128;
        if (a & 0x1000 != 0) ratio = (ratio * 0xa9f746462d870fdf8a65dc1f90e061e4) >> 128;
        if (a & 0x2000 != 0) ratio = (ratio * 0x70d869a156d2a1b890bb3df62baf32f6) >> 128;
        if (a & 0x4000 != 0) ratio = (ratio * 0x31be135f97d08fd981231505542fcfa5) >> 128;
        if (a & 0x8000 != 0) ratio = (ratio * 0x9aa508b5b7a84e1c677de54f3e99bc8) >> 128;
        if (a & 0x10000 != 0) ratio = (ratio * 0x5d6af8dedb81196699c329225ee604) >> 128;
        if (a & 0x20000 != 0) ratio = (ratio * 0x2216e584f5fa1ea926041bedfe97) >> 128;
        if (a & 0x40000 != 0) ratio = (ratio * 0x48a170391f7dc42444e8fa2) >> 128;
        if (tick > 0) ratio = _mulDiv(1 << 128, 1 << 128, ratio);
    }

    /// @dev floor(x * y / d) with a 512-bit intermediate product; reverts when d == 0 or the result exceeds 256 bits.
    function _mulDiv(uint256 x, uint256 y, uint256 d) internal pure returns (uint256 result) {
        unchecked {
            uint256 lo = x * y;
            uint256 hi;
            assembly ("memory-safe") {
                let mm := mulmod(x, y, not(0))
                hi := sub(sub(mm, lo), lt(mm, lo))
            }
            if (hi == 0) {
                require(d > 0);
                return lo / d;
            }
            require(d > hi);
            uint256 rem;
            assembly ("memory-safe") {
                rem := mulmod(x, y, d)
                hi := sub(hi, gt(rem, lo))
                lo := sub(lo, rem)
            }
            uint256 twos = d & (~d + 1);
            assembly ("memory-safe") {
                d := div(d, twos)
                lo := div(lo, twos)
                twos := add(div(sub(0, twos), twos), 1)
            }
            lo |= hi * twos;
            uint256 inv = (3 * d) ^ 2;
            inv *= 2 - d * inv;
            inv *= 2 - d * inv;
            inv *= 2 - d * inv;
            inv *= 2 - d * inv;
            inv *= 2 - d * inv;
            inv *= 2 - d * inv;
            result = lo * inv;
        }
    }
}
