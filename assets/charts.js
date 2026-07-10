/**
 * 海龟交易策略回测看板 - 图表与交互逻辑
 * 使用IIFE封装，全局暴露 window.runDashboard
 */
(function() {
  var chartEquity = null;
  var chartDrawdown = null;
  var chartPnlDist = null;
  var chartSysCompare = null;

  function getColors() {
    var s = getComputedStyle(document.documentElement);
    return {
      accent: s.getPropertyValue('--accent').trim(),
      profit: s.getPropertyValue('--profit').trim(),
      loss: s.getPropertyValue('--loss').trim(),
      textPrimary: s.getPropertyValue('--text-primary').trim(),
      textSecondary: s.getPropertyValue('--text-secondary').trim(),
      border: s.getPropertyValue('--border-color').trim(),
      bgCard: s.getPropertyValue('--bg-card').trim(),
      bgPrimary: s.getPropertyValue('--bg-primary').trim()
    };
  }

  function makeChart(domId) {
    var el = document.getElementById(domId);
    if (!el) return null;
    var chart = echarts.init(el, null, { renderer: 'svg' });
    window.addEventListener('resize', function() {
      chart.resize();
    });
    return chart;
  }

  function disposeAll() {
    if (chartEquity) { chartEquity.dispose(); chartEquity = null; }
    if (chartDrawdown) { chartDrawdown.dispose(); chartDrawdown = null; }
    if (chartPnlDist) { chartPnlDist.dispose(); chartPnlDist = null; }
    if (chartSysCompare) { chartSysCompare.dispose(); chartSysCompare = null; }
  }

  function baseTooltip() {
    return {
      trigger: 'axis',
      appendToBody: true,
      backgroundColor: 'rgba(22, 27, 34, 0.95)',
      borderColor: '#30363d',
      textStyle: { color: '#c9d1d9', fontSize: 12 }
    };
  }

  function fmtMoney(v) {
    if (Math.abs(v) >= 10000) {
      return (v / 10000).toFixed(2) + '万';
    }
    return v.toFixed(2);
  }

  function fmtPct(v) {
    return v.toFixed(2) + '%';
  }

  function renderEquityChart(equity, initial) {
    var c = getColors();
    chartEquity = makeChart('chart-equity');
    if (!chartEquity) return;

    var dates = [];
    var values = [];
    var baseline = [];
    for (var i = 0; i < equity.length; i++) {
      dates.push(equity[i].date);
      values.push(equity[i].value);
      baseline.push(initial);
    }

    chartEquity.setOption({
      animation: false,
      grid: { top: 30, right: 20, bottom: 30, left: 65 },
      tooltip: baseTooltip(),
      legend: {
        top: 0,
        textStyle: { color: c.textSecondary, fontSize: 11 },
        itemWidth: 14,
        itemHeight: 2
      },
      xAxis: {
        type: 'category',
        data: dates,
        axisLine: { lineStyle: { color: c.border } },
        axisLabel: { color: c.textSecondary, fontSize: 10, rotate: 0 },
        axisTick: { show: false },
        splitLine: { show: false }
      },
      yAxis: {
        type: 'value',
        axisLine: { show: false },
        axisLabel: {
          color: c.textSecondary, fontSize: 10,
          formatter: function(v) { return fmtMoney(v); }
        },
        splitLine: { lineStyle: { color: c.border, type: 'dashed' } }
      },
      series: [
        {
          name: '策略资金',
          type: 'line',
          data: values,
          lineStyle: { color: c.accent, width: 1.5 },
          itemStyle: { color: c.accent },
          showSymbol: false,
          areaStyle: {
            color: {
              type: 'linear', x: 0, y: 0, x2: 0, y2: 1,
              colorStops: [
                { offset: 0, color: 'rgba(88,166,255,0.25)' },
                { offset: 1, color: 'rgba(88,166,255,0.02)' }
              ]
            }
          },
          z: 2
        },
        {
          name: '初始资金',
          type: 'line',
          data: baseline,
          lineStyle: { color: c.textSecondary, width: 1, type: 'dashed' },
          itemStyle: { color: c.textSecondary },
          showSymbol: false,
          z: 1
        }
      ]
    });
  }

  function renderDrawdownChart(equity) {
    var c = getColors();
    chartDrawdown = makeChart('chart-drawdown');
    if (!chartDrawdown) return;

    var dates = [];
    var ddValues = [];
    var cummax = equity.length > 0 ? equity[0].value : 0;

    for (var i = 0; i < equity.length; i++) {
      if (equity[i].value > cummax) cummax = equity[i].value;
      var dd = ((equity[i].value - cummax) / cummax) * 100;
      dates.push(equity[i].date);
      ddValues.push(Math.round(dd * 100) / 100);
    }

    chartDrawdown.setOption({
      animation: false,
      grid: { top: 20, right: 20, bottom: 30, left: 55 },
      tooltip: baseTooltip(),
      xAxis: {
        type: 'category',
        data: dates,
        axisLine: { lineStyle: { color: c.border } },
        axisLabel: { color: c.textSecondary, fontSize: 10 },
        axisTick: { show: false }
      },
      yAxis: {
        type: 'value',
        axisLine: { show: false },
        axisLabel: {
          color: c.textSecondary, fontSize: 10,
          formatter: function(v) { return v.toFixed(1) + '%'; }
        },
        splitLine: { lineStyle: { color: c.border, type: 'dashed' } }
      },
      series: [
        {
          name: '回撤',
          type: 'line',
          data: ddValues,
          lineStyle: { color: c.loss, width: 1.5 },
          itemStyle: { color: c.loss },
          showSymbol: false,
          areaStyle: {
            color: {
              type: 'linear', x: 0, y: 0, x2: 0, y2: 1,
              colorStops: [
                { offset: 0, color: 'rgba(248,81,73,0.02)' },
                { offset: 1, color: 'rgba(248,81,73,0.3)' }
              ]
            }
          }
        }
      ]
    });
  }

  function renderPnlDistChart(trades) {
    var c = getColors();
    chartPnlDist = makeChart('chart-pnl-dist');
    if (!chartPnlDist) return;

    var pnls = [];
    for (var i = 0; i < trades.length; i++) {
      pnls.push(trades[i].pnl);
    }

    if (pnls.length === 0) {
      chartPnlDist.setOption({
        animation: false,
        title: { text: '无交易数据', left: 'center', top: 'center', textStyle: { color: c.textSecondary, fontSize: 14 } }
      });
      return;
    }

    pnls.sort(function(a, b) { return a - b; });
    var minPnl = pnls[0];
    var maxPnl = pnls[pnls.length - 1];
    var binCount = Math.min(Math.max(Math.ceil(Math.sqrt(pnls.length)), 8), 30);
    var binWidth = (maxPnl - minPnl) / binCount;
    if (binWidth === 0) binWidth = 1;

    var bins = [];
    var labels = [];
    for (var i = 0; i < binCount; i++) {
      var lo = minPnl + i * binWidth;
      var hi = lo + binWidth;
      labels.push(fmtMoney(lo));
      bins.push(0);
    }
    // 最后一个bin包含右端点
    for (var i = 0; i < pnls.length; i++) {
      var idx = Math.floor((pnls[i] - minPnl) / binWidth);
      if (idx >= binCount) idx = binCount - 1;
      if (idx < 0) idx = 0;
      bins[idx]++;
    }

    var barColors = [];
    for (var i = 0; i < binCount; i++) {
      var midVal = minPnl + (i + 0.5) * binWidth;
      barColors.push(midVal >= 0 ? c.profit : c.loss);
    }

    chartPnlDist.setOption({
      animation: false,
      grid: { top: 20, right: 20, bottom: 40, left: 45 },
      tooltip: Object.assign(baseTooltip(), {
        trigger: 'axis',
        formatter: function(params) {
          if (!params || params.length === 0) return '';
          var p = params[0];
          return p.name + '<br/>次数: ' + p.value;
        }
      }),
      xAxis: {
        type: 'category',
        data: labels,
        axisLine: { lineStyle: { color: c.border } },
        axisLabel: { color: c.textSecondary, fontSize: 9, rotate: 45 },
        axisTick: { show: false }
      },
      yAxis: {
        type: 'value',
        axisLine: { show: false },
        axisLabel: { color: c.textSecondary, fontSize: 10 },
        splitLine: { lineStyle: { color: c.border, type: 'dashed' } }
      },
      series: [
        {
          name: '次数',
          type: 'bar',
          data: bins,
          itemStyle: { color: function(params) { return barColors[params.dataIndex]; } },
          barMaxWidth: 20
        }
      ]
    });
  }

  function renderSysCompareChart(trades) {
    var c = getColors();
    chartSysCompare = makeChart('chart-sys-compare');
    if (!chartSysCompare) return;

    var sys1Trades = [];
    var sys2Trades = [];
    for (var i = 0; i < trades.length; i++) {
      if (trades[i].system === 1) sys1Trades.push(trades[i]);
      else sys2Trades.push(trades[i]);
    }

    var sys1Wins = 0, sys1Losses = 0, sys1TotalPnl = 0;
    for (var i = 0; i < sys1Trades.length; i++) {
      sys1TotalPnl += sys1Trades[i].pnl;
      if (sys1Trades[i].pnl > 0) sys1Wins++; else sys1Losses++;
    }
    var sys2Wins = 0, sys2Losses = 0, sys2TotalPnl = 0;
    for (var i = 0; i < sys2Trades.length; i++) {
      sys2TotalPnl += sys2Trades[i].pnl;
      if (sys2Trades[i].pnl > 0) sys2Wins++; else sys2Losses++;
    }

    chartSysCompare.setOption({
      animation: false,
      grid: { top: 30, right: 20, bottom: 30, left: 55 },
      tooltip: Object.assign(baseTooltip(), {
        trigger: 'axis',
        formatter: function(params) {
          if (!params) return '';
          var result = params[0].axisValue + '<br/>';
          for (var i = 0; i < params.length; i++) {
            result += params[i].marker + ' ' + params[i].seriesName + ': ' + params[i].value + '<br/>';
          }
          return result;
        }
      }),
      legend: {
        top: 0,
        textStyle: { color: c.textSecondary, fontSize: 11 },
        itemWidth: 14,
        itemHeight: 8
      },
      xAxis: {
        type: 'category',
        data: ['盈利次数', '亏损次数', '总盈亏(万)'],
        axisLine: { lineStyle: { color: c.border } },
        axisLabel: { color: c.textSecondary, fontSize: 11 },
        axisTick: { show: false }
      },
      yAxis: {
        type: 'value',
        axisLine: { show: false },
        axisLabel: { color: c.textSecondary, fontSize: 10 },
        splitLine: { lineStyle: { color: c.border, type: 'dashed' } }
      },
      series: [
        {
          name: '系统一',
          type: 'bar',
          barGap: '30%',
          barMaxWidth: 30,
          data: [
            { value: sys1Wins, itemStyle: { color: c.accent } },
            { value: sys1Losses, itemStyle: { color: c.accent } },
            { value: Math.round(sys1TotalPnl / 100) / 100, itemStyle: { color: sys1TotalPnl >= 0 ? c.profit : c.loss } }
          ]
        },
        {
          name: '系统二',
          type: 'bar',
          barGap: '30%',
          barMaxWidth: 30,
          data: [
            { value: sys2Wins, itemStyle: { color: '#8b949e' } },
            { value: sys2Losses, itemStyle: { color: '#8b949e' } },
            { value: Math.round(sys2TotalPnl / 100) / 100, itemStyle: { color: sys2TotalPnl >= 0 ? c.profit : c.loss } }
          ]
        }
      ]
    });
  }

  function updateMetricCards(summary) {
    var pairs = [
      { id: 'm-total-return', val: summary.totalReturn, fmt: fmtPct, negative: true },
      { id: 'm-annual-return', val: summary.annualReturn, fmt: fmtPct, negative: true },
      { id: 'm-max-drawdown', val: summary.maxDrawdown, fmt: fmtPct, negative: true },
      { id: 'm-sharpe', val: summary.sharpe, fmt: function(v) { return v.toFixed(3); }, negative: true },
      { id: 'm-sortino', val: summary.sortino, fmt: function(v) { return v.toFixed(3); }, negative: true },
      { id: 'm-calmar', val: summary.calmar, fmt: function(v) { return v.toFixed(3); }, negative: true },
      { id: 'm-win-rate', val: summary.winRate, fmt: fmtPct, negative: false },
      { id: 'm-profit-factor', val: summary.profitFactor, fmt: function(v) { return v.toFixed(2); }, negative: false }
    ];

    for (var i = 0; i < pairs.length; i++) {
      var el = document.getElementById(pairs[i].id);
      if (!el) continue;
      var val = pairs[i].val;
      el.textContent = pairs[i].fmt(val);
      el.className = 'metric-value';
      if (pairs[i].negative && val < 0) {
        el.className = 'metric-value negative';
      } else if (val > 0) {
        el.className = 'metric-value positive';
      }
    }
  }

  function renderTradeTable(trades) {
    var emptyEl = document.getElementById('trade-empty');
    var tableEl = document.getElementById('trade-table');
    var tbodyEl = document.getElementById('trade-tbody');

    if (!tbodyEl) return;

    if (trades.length === 0) {
      if (emptyEl) emptyEl.style.display = '';
      if (tableEl) tableEl.style.display = 'none';
      return;
    }

    if (emptyEl) emptyEl.style.display = 'none';
    if (tableEl) tableEl.style.display = '';

    var html = '';
    for (var i = 0; i < trades.length; i++) {
      var t = trades[i];
      var dirClass = t.direction === 'long' ? 'dir-long' : 'dir-short';
      var dirText = t.direction === 'long' ? '做多' : '做空';
      var pnlClass = t.pnl >= 0 ? 'pnl-positive' : 'pnl-negative';
      var pnlText = t.pnl >= 0 ? '+' + fmtMoney(t.pnl) : fmtMoney(t.pnl);
      var reasonText = t.exitReason === 'stop' ? '止损' : '信号出场';

      html += '<tr>';
      html += '<td>' + t.id + '</td>';
      html += '<td class="' + dirClass + '">' + dirText + '</td>';
      html += '<td>系统' + t.system + '</td>';
      html += '<td>' + t.entryDate + '</td>';
      html += '<td>' + t.exitDate + '</td>';
      html += '<td>' + reasonText + '</td>';
      html += '<td>' + t.units + '</td>';
      html += '<td>' + t.avgEntry.toFixed(2) + '</td>';
      html += '<td>' + t.exitPrice.toFixed(2) + '</td>';
      html += '<td class="' + pnlClass + '">' + pnlText + '</td>';
      html += '<td>' + t.holdingDays + '</td>';
      html += '</tr>';
    }

    tbodyEl.innerHTML = html;
  }

  window.runDashboard = function() {
    var btn = document.getElementById('btn-run');
    if (btn) {
      btn.disabled = true;
      btn.textContent = '计算中...';
    }

    // 使用setTimeout让UI更新后再执行计算
    setTimeout(function() {
      try {
        // 读取参数
        var stockName = document.getElementById('stock-select').value;
        var data = STOCK_DATA[stockName];
        if (!data) {
          alert('未找到股票数据: ' + stockName);
          return;
        }

        var params = {
          sys1Period: parseInt(document.getElementById('sys1-entry').value) || 20,
          sys2Period: parseInt(document.getElementById('sys2-entry').value) || 55,
          sys1Exit: parseInt(document.getElementById('sys1-exit').value) || 10,
          sys2Exit: parseInt(document.getElementById('sys2-exit').value) || 20,
          atrPeriod: parseInt(document.getElementById('atr-period').value) || 20,
          riskPerUnit: parseFloat(document.getElementById('risk-pct').value) / 100 || 0.01,
          commissionRate: parseFloat(document.getElementById('commission').value) / 100 || 0.001,
          stampRate: parseFloat(document.getElementById('stamp').value) / 100 || 0.0005,
          allowShort: document.getElementById('allow-short').checked,
          initialCapital: (parseFloat(document.getElementById('initial-capital').value) || 100) * 10000
        };

        // 执行回测
        var result = TurtleBacktest.run(data, params);

        // 销毁旧图表
        disposeAll();

        // 更新指标卡片
        updateMetricCards(result.summary);

        // 渲染图表
        renderEquityChart(result.equity, params.initialCapital);
        renderDrawdownChart(result.equity);
        renderPnlDistChart(result.trades);
        renderSysCompareChart(result.trades);

        // 渲染交易明细
        renderTradeTable(result.trades);

      } catch (e) {
        alert('回测执行出错: ' + e.message);
        console.error(e);
      } finally {
        if (btn) {
          btn.disabled = false;
          btn.textContent = '运行回测';
        }
      }
    }, 50);
  };

  // 页面加载完成后自动运行一次回测
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function() {
      setTimeout(function() { window.runDashboard(); }, 100);
    });
  } else {
    setTimeout(function() { window.runDashboard(); }, 100);
  }

})();
