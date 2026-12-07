import React,{useEffect,useRef,useState} from 'react';
import {createChart,CandlestickSeries,HistogramSeries,ColorType,LineStyle} from 'lightweight-charts';

const money=c=>`$${(c/100).toFixed(2)}`;
const countdown=(expires,now)=>{const s=Math.max(0,Math.ceil((expires-now)/1000));return `${String(Math.floor(s/60)).padStart(2,'0')}:${String(s%60).padStart(2,'0')}`;};
const volumeRow=x=>({time:x.time,value:x.volume,color:x.close>=x.open?'#24694f':'#713d4a'});
const candleRow=({time,open,high,low,close})=>({time,open,high,low,close});

// The original Market chart: PostgreSQL OHLC history + gateway WebSocket updates.
// Trade overlays are added to the same series; no separate tick-derived chart.
export default function MarketChart({accountId,symbol,interval,live,trades,now,lastResult}){
  const el=useRef(null),ref=useRef(null),latest=useRef(live),drawMode=useRef(null);
  const storageKey=`ms:levels:${accountId}:${symbol}`;
  const [levels,setLevels]=useState(()=>{try{const value=JSON.parse(localStorage.getItem(storageKey)||"[]");return Array.isArray(value)?value.filter(x=>["support","resistance"].includes(x.kind)&&Number.isFinite(x.price)&&x.price>0).slice(0,50):[]}catch{return []}}),[tool,setTool]=useState(null);
  drawMode.current=tool;
  useEffect(()=>{try{localStorage.setItem(storageKey,JSON.stringify(levels))}catch{}},[levels,storageKey]);
  function zoom(factor){const scale=ref.current?.chart.timeScale();const range=scale?.getVisibleLogicalRange();if(!range)return;const width=Math.min(3000,Math.max(8,(range.to-range.from)*factor));scale.setVisibleLogicalRange({from:range.to-width,to:range.to});}
  function resetZoom(){const r=ref.current;if(!r)return;const n=r.series.data().length;if(n)r.chart.timeScale().setVisibleLogicalRange({from:Math.max(0,n-80),to:n+5});}
  const [error,setError]=useState(''),[count,setCount]=useState(0),[hasData,setHasData]=useState(false);
  latest.current=live;
  useEffect(()=>{
    let cancelled=false;
    const chart=createChart(el.current,{autoSize:true,layout:{background:{type:ColorType.Solid,color:'#111923'},textColor:'#9daebf'},grid:{vertLines:{color:'#1d2937'},horzLines:{color:'#1d2937'}},timeScale:{timeVisible:true,secondsVisible:false,rightOffset:5},rightPriceScale:{borderColor:'#26384b'}});
    const precision=symbol==='XRPUSDT'?5:symbol==='SOLUSDT'?4:2;
    const series=chart.addSeries(CandlestickSeries,{upColor:'#36c99c',downColor:'#f06c7e',wickUpColor:'#36c99c',wickDownColor:'#f06c7e',borderVisible:false,priceFormat:{type:'price',precision,minMove:10**(-precision)}});
    const vol=chart.addSeries(HistogramSeries,{priceScaleId:'volume',priceFormat:{type:'volume'}});
    chart.priceScale('volume').applyOptions({scaleMargins:{top:0.85,bottom:0}});
    const state={chart,series,vol,last:0,lastEvent:-1,closedThrough:0,ready:false,fitted:false,lines:new Map(),levelLines:[],recent:new Map()};ref.current=state;
    const click=param=>{if(!drawMode.current||!param.point)return;const price=series.coordinateToPrice(param.point.y);if(price==null||!Number.isFinite(price)||Number(price.toFixed(precision))<=0)return;const kind=drawMode.current;drawMode.current=null;setTool(null);setLevels(old=>[...old,{kind,price:Number(price.toFixed(precision))}].slice(-50));};chart.subscribeClick(click);
    function apply(x){
      if(!x||x.symbol!==symbol||x.interval!==interval)return;
      const time=Number(x.openTime)/1000,event=Number(x.time);
      const row={time,open:+x.open,high:+x.high,low:+x.low,close:+x.close,volume:+x.volume};
      if(!Object.values(row).every(Number.isFinite)||!Number.isFinite(event)||time<=state.closedThrough||time<state.last||time===state.last&&event<state.lastEvent)return;
      // Retain a small set of recent live candles until PostgreSQL catches up.
      state.recent.set(time,row);while(state.recent.size>10)state.recent.delete(state.recent.keys().next().value);
      series.update(candleRow(row));vol.update(volumeRow(row));state.last=time;state.lastEvent=event;setHasData(true);
      if(!state.fitted){chart.timeScale().fitContent();state.fitted=true;}
    }
    state.apply=apply;
    async function load(){
      try{
        const response=await fetch(`/api/candles?symbol=${encodeURIComponent(symbol)}&interval=${encodeURIComponent(interval)}`,{cache:'no-store'});
        if(!response.ok)throw Error(`Candle history unavailable (HTTP ${response.status})`);
        const rows=await response.json();if(cancelled)return;
        const merged=new Map(rows.map(x=>[x.time,x]));
        for(const [time,row] of state.recent){if(!merged.has(time))merged.set(time,row);}
        state.closedThrough=rows.at(-1)?.time??0;
        const all=[...merged.values()].sort((a,b)=>a.time-b.time);
        const range=state.fitted?chart.timeScale().getVisibleRange():null;
        const following=state.fitted&&chart.timeScale().scrollPosition()>=-1;
        series.setData(all.map(candleRow));vol.setData(all.map(volumeRow));
        const last=all.at(-1)?.time??0;if(last!==state.last)state.lastEvent=-1;state.last=last;state.ready=true;
        setCount(rows.length);setHasData(Boolean(all.length));setError('');
        if(!state.fitted&&all.length){chart.timeScale().setVisibleLogicalRange({from:Math.max(0,all.length-80),to:all.length+5});state.fitted=true;}
        else if(range&&!following)chart.timeScale().setVisibleRange(range);
        apply(latest.current);
      }catch(e){if(!cancelled){setError(e.message);state.ready=true;apply(latest.current);}}
    }
    load();const timer=setInterval(load,30000);
    return()=>{cancelled=true;clearInterval(timer);ref.current=null;chart.unsubscribeClick(click);chart.remove();};
  },[symbol,interval]);
  useEffect(()=>{if(ref.current?.ready)ref.current.apply(live);},[live]);
  useEffect(()=>{
    const r=ref.current;if(!r)return;
    const active=trades.filter(t=>t.symbol===symbol);const ids=new Set(active.map(t=>t.id));
    for(const [id,line] of r.lines){if(!ids.has(id)){r.series.removePriceLine(line);r.lines.delete(id);}}
    for(const t of active){const title=`${t.direction} ${money(t.stakeCents)} · ${t.expiresMs>now?countdown(t.expiresMs,now):'SETTLING'}`;const options={price:Number(t.entryPrice),color:t.direction==='BUY'?'#23c79a':'#f05a72',lineWidth:2,lineStyle:LineStyle.Solid,axisLabelVisible:true,title};const old=r.lines.get(t.id);if(old)old.applyOptions(options);else r.lines.set(t.id,r.series.createPriceLine(options));}
  },[trades,now,symbol,interval]);
  useEffect(()=>{const r=ref.current;if(!r)return;for(const line of r.levelLines)r.series.removePriceLine(line);r.levelLines=levels.map(level=>r.series.createPriceLine({price:level.price,color:level.kind==='support'?'#60a5fa':'#fbbf24',lineWidth:2,lineStyle:LineStyle.Solid,axisLabelVisible:true,title:level.kind==='support'?'Support':'Resistance'}));},[levels,symbol,interval]);
  return <><div className="chart-tools"><button title="Zoom in" aria-label="Zoom in" onClick={()=>zoom(.7)}>＋ Zoom</button><button title="Zoom out" aria-label="Zoom out" onClick={()=>zoom(1.4)}>− Zoom</button><button onClick={resetZoom}>Reset view</button><button aria-pressed={tool==='support'} className={tool==='support'?'selected':''} onClick={()=>setTool(tool==='support'?null:'support')}>━ Support</button><button aria-pressed={tool==='resistance'} className={tool==='resistance'?'selected':''} onClick={()=>setTool(tool==='resistance'?null:'resistance')}>━ Resistance</button><button disabled={!levels.length} onClick={()=>setLevels(x=>x.slice(0,-1))}>Undo</button><button disabled={!levels.length} onClick={()=>setLevels([])}>Clear levels</button><span className="drawing-hint">{tool?`Click chart to place ${tool}`:'Scroll / pinch to zoom · drag to pan'}</span></div><div className="paper-chart-meta"><small>{count.toLocaleString()} historical candles · 48-hour history</small>{error&&<small role="alert" className="bad">{error}</small>}</div><div className="paper-chart-wrap"><div ref={el} className="paper-chart"/>{lastResult&&hasData&&<div className={`paper-chart-result ${lastResult.status==='WIN'?'won':lastResult.status==='LOSS'?'lost':'neutral'}`}><small>LAST SETTLED TRADE · {lastResult.direction}</small><strong>{lastResult.status==='VOID'?'REFUNDED':lastResult.status} {lastResult.pnlCents>0?'+':lastResult.pnlCents<0?'−':''}{money(Math.abs(lastResult.pnlCents))}</strong></div>}{!hasData&&<div className="paper-empty-chart">Waiting for Binance candle history / live updates…</div>}</div></>;
}
