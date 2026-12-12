import { useState } from 'react';
import './garden.css';

const gardens = [
  { name: 'Clover Hollow', points: [[18,65],[32,34],[49,59],[65,32],[82,53]] },
  { name: 'Peach Pond', points: [[15,48],[29,69],[39,35],[56,53],[73,29],[86,62]] },
  { name: 'Moonbell Hill', points: [[16,63],[24,32],[42,48],[52,72],[66,45],[78,24],[88,56]] },
];
const nest = [6,48];
const cost = (a:number[], b:number[]) => Math.ceil(Math.hypot(a[0]-b[0], a[1]-b[1])/4);
const colors = ['#ffa59d','#dbb2ef','#ffe19a'];

function Flower({color, lit}:{color:string;lit:boolean}) {
  return <svg viewBox="0 0 72 84" aria-hidden="true">
    <path d="M36 74 Q42 57 36 39 M38 64 Q20 65 18 53 Q33 52 38 64 M39 57 Q54 55 57 44 Q42 44 39 57" fill="#77b995" stroke="#77b995" strokeWidth="3"/>
    {Array.from({length:6},(_,i)=><ellipse key={i} cx="36" cy="21" rx="9" ry="15" transform={'rotate('+i*60+' 36 34)'} fill={lit?color:'#839aa2'} />)}
    <circle cx="36" cy="34" r="10" fill={lit?'#ffdf75':'#c6bba3'}/><path d="M31 34q5 6 10 0" fill="none" stroke="#463d49" strokeLinecap="round" strokeWidth="2"/>
  </svg>;
}

export function Garden(){
  const [level,setLevel]=useState(0);
  const [path,setPath]=useState<number[]>([]);
  const [started,setStarted]=useState(false);
  const garden=gardens[level], points=garden.points;
  const current=path.length?points[path[path.length-1]]:nest;
  const budget=points.reduce((sum,p,i)=>sum+cost(i?points[i-1]:nest,p),0)+3;
  const glow=budget-path.reduce((sum,n,i)=>sum+cost(i?points[path[i-1]]:nest,points[n]),0);
  const won=path.length===points.length;
  const stuck=!won && points.every((p,i)=>path.includes(i)||cost(current,p)>glow);
  function advance(){setLevel((level+1)%gardens.length);setPath([]);}
  return <main className="garden">
    <header><strong>✦ &nbsp; Luma &amp; the Moonbells</strong><a href="/?game=runner">Arcade ↗</a></header>
    <section className="garden-heading"><div><small>GARDEN 0{level+1} / 03</small><h1>{garden.name}</h1></div>
    <div className="glow"><small>GLOW</small><b>✦ {glow}</b></div></section>
    <section className="meadow" aria-label="Flower garden">
      <div className="moon"/><div className="ridge"/><div className="ridge near"/>
      <svg className="flight" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <polyline points={[nest,...path.map(i=>points[i])].map(p=>p.join(',')).join(' ')} fill="none" stroke="#ffe999" strokeWidth=".5" strokeDasharray="1 1.3"/>
      </svg>
      {points.map((p,i)=><button key={level+'-'+i} className={'flower '+(path.includes(i)?'lit':'')} style={{left:p[0]+'%',top:p[1]+'%'}} disabled={!started||path.includes(i)||cost(current,p)>glow} aria-label={'Bloom flower '+(i+1)+' for '+cost(current,p)+' glow'} onClick={()=>setPath([...path,i])}><Flower color={colors[i%3]} lit={path.includes(i)}/><span>{path.includes(i)?'✓':'✦ '+cost(current,p)}</span></button>)}
      <div className="luma" aria-label="Luma" style={{left:current[0]+'%',top:current[1]+'%'}}>•ᴗ•</div>
      {!started && <div className="veil"><article><small>A FIREFLY PUZZLE</small><h2>Wake the garden.</h2><p>Guide Luma from flower to flower. Short flights save glow. Can you light every bloom?</p><button onClick={()=>setStarted(true)}>Let’s fly →</button></article></div>}
    </section>
    <footer><div aria-live="polite"><small>{path.length} / {points.length} BLOOMS</small><p>{won?(level===2?'All three gardens are glowing!':'Every moonbell is glowing!'):stuck?'Low on glow. Undo a flight to try a shorter route.':'Pick a flower. Its number is the glow needed to fly there.'}</p></div>
    {won?<button onClick={advance}>{level===2?'Play again':'Next garden'} →</button>:<button disabled={!path.length} onClick={()=>setPath(path.slice(0,-1))}>↶ Undo flight</button>}</footer>
  </main>;
}
