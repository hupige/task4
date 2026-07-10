/**
 * 海龟交易策略回测引擎 (JavaScript版)
 * 纯前端运算，无需后端服务
 */
var TurtleBacktest = (function() {

    /**
     * 计算ATR (Average True Range)
     * N = TR的20日简单移动平均
     */
    function calcATR(data, period) {
        var tr = [];
        for (var i = 0; i < data.length; i++) {
            var h = data[i].high, l = data[i].low;
            var prevClose = i > 0 ? data[i-1].close : data[i].open;
            var trVal = Math.max(h - l, Math.abs(h - prevClose), Math.abs(l - prevClose));
            tr.push(trVal);
        }
        var atr = [];
        for (var i = 0; i < data.length; i++) {
            if (i < period - 1) { atr.push(null); continue; }
            var sum = 0;
            for (var j = i - period + 1; j <= i; j++) sum += tr[j];
            atr.push(sum / period);
        }
        return atr;
    }

    /**
     * 生成入场信号
     * 系统一: 20日突破, 系统二: 55日突破
     */
    function genSignals(data, sys1Period, sys2Period) {
        var signals = [];
        for (var i = 0; i < data.length; i++) {
            var sig = {
                sys1Long: 0, sys1Short: 0,
                sys2Long: 0, sys2Short: 0,
                sys1High: 0, sys1Low: 0,
                sys2High: 0, sys2Low: 0
            };
            if (i >= sys1Period) {
                var maxH1 = -Infinity, minL1 = Infinity;
                for (var j = i - sys1Period; j < i; j++) {
                    if (data[j].high > maxH1) maxH1 = data[j].high;
                    if (data[j].low < minL1) minL1 = data[j].low;
                }
                sig.sys1High = maxH1; sig.sys1Low = minL1;
                if (data[i].close > maxH1) sig.sys1Long = 1;
                if (data[i].close < minL1) sig.sys1Short = 1;
            }
            if (i >= sys2Period) {
                var maxH2 = -Infinity, minL2 = Infinity;
                for (var j = i - sys2Period; j < i; j++) {
                    if (data[j].high > maxH2) maxH2 = data[j].high;
                    if (data[j].low < minL2) minL2 = data[j].low;
                }
                sig.sys2High = maxH2; sig.sys2Low = minL2;
                if (data[i].close > maxH2) sig.sys2Long = 1;
                if (data[i].close < minL2) sig.sys2Short = 1;
            }
            signals.push(sig);
        }
        return signals;
    }

    /**
     * 生成出场触发线
     */
    function genExitLevels(data, sys1Exit, sys2Exit) {
        var exits = [];
        for (var i = 0; i < data.length; i++) {
            var ex = { sys1Low: null, sys1High: null, sys2Low: null, sys2High: null };
            if (i >= sys1Exit) {
                var minL = Infinity, maxH = -Infinity;
                for (var j = i - sys1Exit; j < i; j++) {
                    if (data[j].low < minL) minL = data[j].low;
                    if (data[j].high > maxH) maxH = data[j].high;
                }
                ex.sys1Low = minL; ex.sys1High = maxH;
            }
            if (i >= sys2Exit) {
                var minL = Infinity, maxH = -Infinity;
                for (var j = i - sys2Exit; j < i; j++) {
                    if (data[j].low < minL) minL = data[j].low;
                    if (data[j].high > maxH) maxH = data[j].high;
                }
                ex.sys2Low = minL; ex.sys2High = maxH;
            }
            exits.push(ex);
        }
        return exits;
    }

    /**
     * 运行完整回测
     * @param {Array} data - OHLCV数据
     * @param {Object} params - 策略参数
     * @returns {Object} { trades, equity, summary }
     */
    function run(data, params) {
        var sys1Period = params.sys1Period || 20;
        var sys2Period = params.sys2Period || 55;
        var sys1Exit = params.sys1Exit || 10;
        var sys2Exit = params.sys2Exit || 20;
        var atrPeriod = params.atrPeriod || 20;
        var riskPerUnit = params.riskPerUnit || 0.01;
        var initialCapital = params.initialCapital || 1000000;
        var allowShort = params.allowShort !== undefined ? params.allowShort : true;
        var commissionRate = params.commissionRate || 0.001; // 交易成本率
        var stampRate = params.stampRate || 0.0005; // 印花税率

        var atr = calcATR(data, atrPeriod);
        var signals = genSignals(data, sys1Period, sys2Period);
        var exits = genExitLevels(data, sys1Exit, sys2Exit);

        var accountValue = initialCapital;
        var positions = [];
        var trades = [];
        var equity = [];
        var tradeId = 0;

        var lastSys1Long = null;
        var lastSys1Short = null;

        var warmup = Math.max(sys2Period, atrPeriod, sys1Exit, sys2Exit) + 5;

        // 计算单位大小: unitSize = (净值 × riskPerUnit) / (ATR × 点值)
        // 点值=1(股票每变动1元盈亏1元)
        function calcUnitSize(accountVal, atrVal) {
            if (atrVal <= 0 || accountVal <= 0) return 1;
            return Math.max(1, Math.round(accountVal * riskPerUnit / atrVal));
        }

        for (var i = warmup; i < data.length; i++) {
            var row = data[i];
            var close = row.close, high = row.high, low = row.low;
            var atrVal = atr[i];
            var sig = signals[i];
            var ex = exits[i];

            if (atrVal === null || atrVal <= 0) {
                equity.push({ date: row.date, value: Math.round(accountValue), pos: 0 });
                continue;
            }

            var currentUnitSize = calcUnitSize(accountValue, atrVal);

            var dailyPnl = 0;

            // 检查止损和出场
            var toClose = [];
            for (var p = 0; p < positions.length; p++) {
                var pos = positions[p];
                var avgPrice = posAvgPrice(pos);
                if (pos.direction === 'long') {
                    dailyPnl += (close - avgPrice) * pos.units.length * pos.unitSize;
                } else {
                    dailyPnl += (avgPrice - close) * pos.units.length * pos.unitSize;
                }

                // 2N止损
                var stopDist = 2 * atrVal;
                var stopPrice = pos.direction === 'long'
                    ? pos.lastAddPrice - stopDist
                    : pos.lastAddPrice + stopDist;
                var stopHit = pos.direction === 'long' ? low <= stopPrice : high >= stopPrice;

                // 反向突破出场
                var exitSig = false;
                if (pos.system === 1) {
                    if (pos.direction === 'long' && ex.sys1Low !== null) exitSig = close < ex.sys1Low;
                    if (pos.direction === 'short' && ex.sys1High !== null) exitSig = close > ex.sys1High;
                } else {
                    if (pos.direction === 'long' && ex.sys2Low !== null) exitSig = close < ex.sys2Low;
                    if (pos.direction === 'short' && ex.sys2High !== null) exitSig = close > ex.sys2High;
                }

                if (stopHit || exitSig) {
                    toClose.push({ pos: pos, reason: stopHit ? 'stop' : 'exit_signal', idx: p });
                }
            }

            // 执行平仓
            for (var t = toClose.length - 1; t >= 0; t--) {
                var item = toClose[t];
                var pos = item.pos;
                var avgPrice = posAvgPrice(pos);
                var pnl = 0, cost = 0;

                if (pos.direction === 'long') {
                    pnl = (close - avgPrice) * pos.units.length * pos.unitSize;
                } else {
                    pnl = (avgPrice - close) * pos.units.length * pos.unitSize;
                }

                // 交易成本
                var totalShares = pos.units.length * pos.unitSize;
                cost = totalShares * avgPrice * commissionRate + totalShares * close * commissionRate;
                if (pos.direction === 'long') cost += totalShares * close * stampRate;
                pnl -= cost;

                accountValue += pnl;
                tradeId++;
                trades.push({
                    id: tradeId,
                    direction: pos.direction,
                    system: pos.system,
                    entryDate: pos.entryDate,
                    exitDate: row.date,
                    exitReason: item.reason,
                    units: pos.units.length,
                    avgEntry: Math.round(avgPrice * 100) / 100,
                    exitPrice: close,
                    pnl: Math.round(pnl * 100) / 100,
                    cost: Math.round(cost * 100) / 100,
                    holdingDays: dayDiff(pos.entryDate, row.date)
                });

                if (pos.system === 1) {
                    if (pos.direction === 'long') lastSys1Long = pnl > 0 ? 'win' : 'loss';
                    else lastSys1Short = pnl > 0 ? 'win' : 'loss';
                }

                positions.splice(item.idx, 1);
            }

            // 检查加仓
            for (var p = 0; p < positions.length; p++) {
                var pos = positions[p];
                if (pos.units.length >= pos.maxUnits) continue;
                var addInt = 0.5 * atrVal;
                var shouldAdd = pos.direction === 'long'
                    ? close >= pos.lastAddPrice + addInt
                    : close <= pos.lastAddPrice - addInt;
                if (shouldAdd) {
                    var newRisk = 2 * atrVal * currentUnitSize;
                    var existRisk = pos.units.length * 2 * atrVal * pos.unitSize;
                    if ((existRisk + newRisk) / accountValue <= 0.04) {
                        pos.units.push({ price: close, date: row.date });
                        pos.lastAddPrice = close;
                    }
                }
            }

            // 检查入场
            if (positions.length === 0) {
                var entered = false;
                var unitSz = currentUnitSize;

                if (!entered && sig.sys1Long === 1) {
                    if (lastSys1Long !== 'loss') {
                        var pos = makePos('long', 1, close, row.date, 2, unitSz);
                        positions.push(pos);
                        lastSys1Long = 'pending';
                        entered = true;
                    }
                }
                if (!entered && allowShort && sig.sys1Short === 1) {
                    if (lastSys1Short !== 'loss') {
                        var pos = makePos('short', 1, close, row.date, 2, unitSz);
                        positions.push(pos);
                        lastSys1Short = 'pending';
                        entered = true;
                    }
                }
                if (!entered && sig.sys2Long === 1) {
                    var pos = makePos('long', 2, close, row.date, 5, unitSz);
                    positions.push(pos);
                    entered = true;
                }
                if (!entered && allowShort && sig.sys2Short === 1) {
                    var pos = makePos('short', 2, close, row.date, 5, unitSz);
                    positions.push(pos);
                }
            }

            equity.push({ date: row.date, value: Math.round(accountValue), pos: positions.length });
        }

        var summary = calcSummary(trades, equity, initialCapital);
        return { trades: trades, equity: equity, summary: summary, atr: atr, signals: signals };
    }

    function makePos(direction, system, price, date, maxUnits, unitSize) {
        return {
            direction: direction,
            system: system,
            units: [{ price: price, date: date }],
            lastAddPrice: price,
            maxUnits: maxUnits,
            entryDate: date,
            unitSize: unitSize || 1
        };
    }

    function posAvgPrice(pos) {
        var sum = 0;
        for (var i = 0; i < pos.units.length; i++) sum += pos.units[i].price;
        return sum / pos.units.length;
    }

    function dayDiff(d1, d2) {
        var a = new Date(d1), b = new Date(d2);
        return Math.round((b - a) / 86400000);
    }

    function calcSummary(trades, equity, initial) {
        if (trades.length === 0) return emptySummary();
        var final = equity[equity.length - 1].value;
        var totalRet = (final / initial - 1) * 100;
        var days = dayDiff(equity[0].date, equity[equity.length - 1].date);
        var years = Math.max(days / 365.25, 0.01);
        var annualRet = (Math.pow(final / initial, 1 / years) - 1) * 100;

        // 日收益率
        var dailyRets = [];
        for (var i = 1; i < equity.length; i++) {
            dailyRets.push((equity[i].value - equity[i-1].value) / equity[i-1].value);
        }
        var annualVol = stdDev(dailyRets) * Math.sqrt(252) * 100;

        // 夏普
        var rf = 0.025;
        var sharpe = annualVol > 0 ? (annualRet / 100 - rf) / (annualVol / 100) : 0;

        // 索提诺
        var negRets = dailyRets.filter(function(r) { return r < 0; });
        var downVol = negRets.length > 0 ? stdDev(negRets) * Math.sqrt(252) : 0;
        var sortino = downVol > 0 ? (annualRet / 100 - rf) / downVol : 0;

        // 最大回撤
        var maxDD = 0, maxDDDuration = 0, cummax = equity[0].value;
        var ddStart = 0, inDD = false, longestDD = 0, ddStartIdx = 0;
        for (var i = 0; i < equity.length; i++) {
            if (equity[i].value > cummax) { cummax = equity[i].value; ddStart = i; }
            var dd = (equity[i].value - cummax) / cummax * 100;
            if (dd < maxDD) maxDD = dd;
            var curDD = i - ddStart;
            if (curDD > longestDD) longestDD = curDD;
        }
        maxDDDuration = longestDD;

        // 卡玛
        var calmar = Math.abs(maxDD) > 0 ? (annualRet / 100) / (Math.abs(maxDD) / 100) : 0;
        var retDD = Math.abs(maxDD) > 0 ? (totalRet / 100) / (Math.abs(maxDD) / 100) : 0;

        // 盈利/亏损
        var wins = [], losses = [];
        var sys1Trades = [], sys2Trades = [];
        var longTrades = [], shortTrades = [];
        var stopTrades = [], exitTrades = [];
        for (var i = 0; i < trades.length; i++) {
            if (trades[i].pnl > 0) wins.push(trades[i]); else losses.push(trades[i]);
            if (trades[i].system === 1) sys1Trades.push(trades[i]); else sys2Trades.push(trades[i]);
            if (trades[i].direction === 'long') longTrades.push(trades[i]); else shortTrades.push(trades[i]);
            if (trades[i].exitReason === 'stop') stopTrades.push(trades[i]); else exitTrades.push(trades[i]);
        }
        var winRate = trades.length > 0 ? wins.length / trades.length * 100 : 0;
        var avgWin = avgField(wins, 'pnl');
        var avgLoss = Math.abs(avgField(losses, 'pnl'));
        var payoff = avgLoss > 0 ? avgWin / avgLoss : 0;
        var pf = sumField(losses, 'pnl') !== 0 ? Math.abs(sumField(wins, 'pnl') / sumField(losses, 'pnl')) : 999;

        // R乘数
        var initialRisk = initial * 0.02;
        var rMultiples = trades.map(function(t) { return t.pnl / initialRisk; });
        var avgR = avg(rMultiples);
        var expectancy = avgR * winRate / 100;

        return {
            initial: initial, final: final,
            totalReturn: r2(totalRet), annualReturn: r2(annualRet),
            annualVolatility: r2(annualVol),
            maxDrawdown: r2(maxDD), maxDDDuration: maxDDDuration,
            sharpe: r3(sharpe), sortino: r3(sortino), calmar: r3(calmar),
            returnDDRatio: r2(retDD),
            trades: trades.length, wins: wins.length, losses: losses.length,
            winRate: r2(winRate),
            avgWin: r2(avgWin), avgLoss: r2(avgLoss),
            payoff: r2(payoff), profitFactor: r2(pf),
            avgR: r2(avgR), expectancy: r3(expectancy),
            avgHold: trades.length > 0 ? r1(avgField(trades, 'holdingDays')) : 0,
            sys1Count: sys1Trades.length, sys2Count: sys2Trades.length,
            longCount: longTrades.length, shortCount: shortTrades.length,
            stopCount: stopTrades.length, exitCount: exitTrades.length,
            sys1Pnl: r2(sumField(sys1Trades, 'pnl')),
            sys2Pnl: r2(sumField(sys2Trades, 'pnl')),
            totalCost: r2(trades.reduce(function(s,t){ return s + t.cost; }, 0))
        };
    }

    function emptySummary() {
        return {
            initial: 1000000, final: 1000000,
            totalReturn: 0, annualReturn: 0, annualVolatility: 0,
            maxDrawdown: 0, maxDDDuration: 0,
            sharpe: 0, sortino: 0, calmar: 0, returnDDRatio: 0,
            trades: 0, wins: 0, losses: 0, winRate: 0,
            avgWin: 0, avgLoss: 0, payoff: 0, profitFactor: 0,
            avgR: 0, expectancy: 0, avgHold: 0,
            sys1Count: 0, sys2Count: 0, longCount: 0, shortCount: 0,
            stopCount: 0, exitCount: 0, sys1Pnl: 0, sys2Pnl: 0, totalCost: 0
        };
    }

    function stdDev(arr) {
        if (arr.length === 0) return 0;
        var m = arr.reduce(function(a,b){return a+b;},0) / arr.length;
        var sq = arr.reduce(function(a,b){return a + Math.pow(b-m,2);},0) / arr.length;
        return Math.sqrt(sq);
    }
    function avg(arr) { return arr.length === 0 ? 0 : arr.reduce(function(a,b){return a+b;},0)/arr.length; }
    function avgField(arr, field) { return arr.length === 0 ? 0 : arr.reduce(function(a,b){return a+b[field];},0)/arr.length; }
    function sumField(arr, field) { return arr.reduce(function(a,b){return a+b[field];},0); }
    function r2(v) { return Math.round(v*100)/100; }
    function r3(v) { return Math.round(v*1000)/1000; }
    function r1(v) { return Math.round(v); }

    return { run: run };
})();
