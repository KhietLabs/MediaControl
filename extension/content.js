"use strict";(()=>{var R=()=>({version:1,language:"auto",shortcuts:!1,overlay:!1,defaults:null,sites:{},excluded:[]});function Y(n){return!!n&&typeof n=="object"&&!Array.isArray(n)}function L(n,r,l){return typeof n=="number"&&Number.isFinite(n)&&n>=r&&n<=l}function re(n){if(typeof n!="string"||n.length>300)return!1;try{let r=new URL(n);return["http:","https:"].includes(r.protocol)&&r.origin===n}catch{return!1}}function ae(n){return Y(n)&&L(n.speed,.25,4)&&L(n.volume,0,1)}function se(n){if(!Y(n)||n.version!==1||!(n.language==="auto"||n.language==="en"||n.language==="vi")||typeof n.shortcuts!="boolean"||typeof n.overlay!="boolean"||!(n.defaults===null||ae(n.defaults))||!Y(n.sites)||Object.keys(n.sites).length>512||!Array.isArray(n.excluded)||n.excluded.length>512||!n.excluded.every(re))throw Error("backup");let r={};for(let[l,c]of Object.entries(n.sites)){if(!re(l)||!ae(c))throw Error("backup");r[l]={speed:c.speed,volume:c.volume}}return{version:1,language:n.language,shortcuts:n.shortcuts,overlay:n.overlay,defaults:n.defaults&&{speed:n.defaults.speed,volume:n.defaults.volume},sites:r,excluded:[...new Set(n.excluded)]}}function V(n,r){return n.excluded.includes(r)?null:n.sites[r]??n.defaults}function _(n,r){return n.language==="auto"?r.toLowerCase().startsWith("vi")?"vi":"en":n.language}function le(n,r){return Number(r.playing)-Number(n.playing)||r.recent-n.recent||r.area-n.area}function P(n){if(!Number.isFinite(n)||n<0)return"00:00";let r=Math.floor(n),l=Math.floor(r/60),c=Math.floor(l/60),b=String(l%60).padStart(2,"0"),d=String(r%60).padStart(2,"0");return c>0?`${c}:${b}:${d}`:`${b}:${d}`}function Se(n,r,l){n/=255,r/=255,l/=255;let c=Math.max(n,r,l),b=Math.min(n,r,l),d=0,p=0,f=(c+b)/2;if(c!==b){let m=c-b;switch(p=f>.5?m/(2-c-b):m/(c+b),c){case n:d=(r-l)/m+(r<l?6:0);break;case r:d=(l-n)/m+2;break;case l:d=(n-r)/m+4;break}d*=60}return[Math.round(d),Math.round(p*100),Math.round(f*100)]}function J(n){let r=2166136261;for(let c=0;c<n.length;c++)r^=n.charCodeAt(c),r=Math.imul(r,16777619);let l=Math.abs(r)%360;return[`hsl(${l}, 88%, 58%)`,`hsl(${(l+48)%360}, 90%, 54%)`,`hsl(${(l+295)%360}, 84%, 60%)`]}function ce(n,r){let l=Array.from({length:12},(d,p)=>({idx:p,weight:0,hSum:0,sSum:0,lSum:0,count:0}));for(let d=0;d<n.length;d+=4){if(n[d+3]<128)continue;let[f,m,y]=Se(n[d],n[d+1],n[d+2]);if(y<10||y>93||m<14)continue;let x=l[Math.floor(f/30)%12],k=m/100*(1-Math.abs(y-52)/60);x.weight+=Math.max(.05,k),x.hSum+=f,x.sSum+=m,x.lSum+=y,x.count++}let c=l.filter(d=>d.count>0).sort((d,p)=>p.weight-d.weight);return c.length?[c[0],c[1]??c[0],c[2]??c[0]].map((d,p)=>{let f=(Math.round(d.hSum/d.count)+(p===1&&c.length<2?42:p===2&&c.length<3?310:0))%360,m=Math.min(96,Math.max(72,Math.round(d.sSum/d.count)+16)),y=Math.min(66,Math.max(50,Math.round(d.lSum/d.count)));return`hsl(${f}, ${m}%, ${y}%)`}):J(r)}function de(n){let r=navigator.mediaSession?.metadata,l="";if(r?.artwork?.length){let p=r.artwork[r.artwork.length-1];p?.src&&(l=p.src)}if(!l&&/(^|\.)youtube\.com$/i.test(location.hostname)){let p=new URLSearchParams(location.search).get("v");p&&/^[\w-]{6,20}$/.test(p)&&(l=`https://i.ytimg.com/vi/${p}/hqdefault.jpg`)}if(!l&&n instanceof HTMLVideoElement&&n.poster&&(l=n.poster),!l){let p=document.querySelector('meta[property="og:image"], meta[name="twitter:image"]')?.getAttribute("content");p&&/^https?:\/\//i.test(p)&&(l=p)}let c=(document.title||"").replace(/\s*[-·|]\s*(YouTube|Spotify|SoundCloud|Apple Music).*$/i,"").trim(),b=(r?.title||c||n.getAttribute("aria-label")||n.title||"Audio Stream").slice(0,110),d=(r?.artist||r?.album||location.hostname.replace(/^www\./,"")).slice(0,80);return{title:b,artist:d,artwork:l}}function Pe(){let n=globalThis;if(n.mcInstalled||!/^https?:$/.test(location.protocol))return;try{if(top?.location.origin!==location.origin)return}catch{return}n.mcInstalled=!0;let r=new WeakMap,l=new WeakMap,c=new WeakMap,b=new WeakSet,d=new Map,p=0,f=R(),m,y,x,k,Q="",X=0,N=e=>{let t=c.get(e);return t||(t={vinyl:!1,loopA:null,loopB:null},c.set(e,t)),t},E=()=>Array.from(document.querySelectorAll("video,audio")),M=()=>f.excluded.includes(location.origin);function C(e){r.has(e)||r.set(e,String(++p));let t=e.getBoundingClientRect(),o=N(e),i=de(e);return{id:r.get(e),title:i.title,video:e instanceof HTMLVideoElement,playing:!e.paused&&!e.ended,speed:e.playbackRate,volume:e.volume,muted:e.muted,seekable:e.seekable.length>0,protected:!!e.mediaKeys||b.has(e),vinyl:o.vinyl,cinema:x===e&&!!y?.isConnected,loopA:o.loopA,loopB:o.loopB,currentTime:Number.isFinite(e.currentTime)?Math.round(e.currentTime*10)/10:0,area:t.width*t.height,recent:l.get(e)||0}}function O(){return E().map(e=>({m:e,p:C(e)})).sort((e,t)=>le(e.p,t.p))[0]?.m}function Z(e){let t=V(f,location.origin);if(t)try{e.playbackRate=t.speed,e.volume=t.volume}catch{}}function q(){k&&(k.style.cssText=Q,k=void 0),y?.remove(),y=void 0,x=void 0}function ue(e){if(x===e&&y?.isConnected){q();return}if(q(),!(e instanceof HTMLVideoElement))return;let t=e,o=e.parentElement;if(o&&o!==document.body&&o!==document.documentElement){let a=o.getBoundingClientRect(),s=e.getBoundingClientRect();a.width<=s.width*1.15&&a.height<=s.height*1.2&&(t=o)}Q=t.style.cssText,getComputedStyle(t).position==="static"&&t.style.setProperty("position","relative","important"),t.style.setProperty("z-index","2147483641","important"),t.style.setProperty("box-shadow","0 24px 90px rgba(0,0,0,0.88)","important"),k=t,x=e;let i=document.createElement("div");i.style.cssText="all:initial!important;position:fixed!important;inset:0!important;background:rgba(3,8,12,0.87)!important;backdrop-filter:blur(4px)!important;z-index:2147483640!important;cursor:pointer!important;transition:opacity .25s!important",i.title="Click anywhere to exit Cinema mode",i.onclick=()=>q(),document.documentElement.append(i),y=i}async function pe(e,t,o){let i=document.createElement("canvas");i.width=28,i.height=28;let a=i.getContext("2d",{willReadFrequently:!0});if(!a)return J(o);if(e instanceof HTMLVideoElement&&e.readyState>=2&&e.videoWidth>0)try{a.drawImage(e,0,0,28,28);let s=a.getImageData(0,0,28,28).data,g=ce(s,o);if(g)return g}catch{}if(t){let s=d.get(t);if(s)return s;try{let g=new Image;g.crossOrigin="anonymous",await new Promise((j,B)=>{let H=window.setTimeout(()=>B(Error("timeout")),2500);g.onload=()=>{clearTimeout(H),j()},g.onerror=()=>{clearTimeout(H),B(Error("cors"))},g.src=t}),a.drawImage(g,0,0,28,28);let h=a.getImageData(0,0,28,28).data,v=ce(h,o);return d.set(t,v),v}catch{}}return J(o)}function me(e){let t=N(e);if(t.vinyl){t.vinylClean?.(),t.vinyl=!1;return}let o=e instanceof HTMLVideoElement,i=o?e.style.opacity:"";o&&e.getBoundingClientRect().width>=160&&e.style.setProperty("opacity","0.02","important");let a=document.createElement("div"),s=a.attachShadow({mode:"closed"}),g=_(f,navigator.language)==="vi",h=0,v=[{name:g?"\u{1F308} T\u1EF1 h\xF2a m\xE0u \u1EA3nh b\xECa":"\u{1F308} Auto Cover Sync",colors:null},{name:"\u{1F52E} Cyberpunk LED",colors:["hsl(292, 92%, 60%)","hsl(190, 95%, 54%)","hsl(338, 92%, 58%)"]},{name:"\u{1F525} Sunset GT LED",colors:["hsl(16, 95%, 58%)","hsl(42, 96%, 55%)","hsl(335, 88%, 56%)"]},{name:"\u{1F332} Emerald Studio",colors:["hsl(160, 88%, 48%)","hsl(82, 88%, 62%)","hsl(188, 86%, 50%)"]}];s.innerHTML=`
      <style>
        :host {
          all: initial;
          position: fixed;
          z-index: 2147483643;
          pointer-events: none;
          --c1: #ff4d79;
          --c2: #7c3aed;
          --c3: #06b6d4;
        }
        /* Outer Diffused Ambilight Car-LED Halo bleeding onto surrounding page */
        .ambilight-halo {
          position: absolute;
          inset: -26px;
          border-radius: 28px;
          background: conic-gradient(from 0deg, var(--c1), var(--c2), var(--c3), var(--c1));
          filter: blur(34px);
          opacity: 0.62;
          animation: ledSpin 7s linear infinite;
          pointer-events: none;
          z-index: 0;
          transition: background 0.9s ease;
        }
        .ambilight-halo[data-paused="true"] { opacity: 0.28; animation-play-state: paused; }

        /* Chasing Interior Car-LED Neon Bezel */
        .led-frame {
          position: relative;
          width: 100%;
          height: 100%;
          border-radius: 16px;
          padding: 2.5px;
          box-sizing: border-box;
          overflow: hidden;
          z-index: 1;
          box-shadow: 0 22px 60px rgba(0,0,0,0.72);
        }
        .led-beam {
          position: absolute;
          inset: -60%;
          background: conic-gradient(
            from 0deg,
            var(--c1) 0deg,
            var(--c2) 95deg,
            var(--c3) 190deg,
            rgba(255,255,255,0.12) 265deg,
            var(--c1) 360deg
          );
          animation: ledSpin 4.2s linear infinite;
        }
        .led-beam[data-paused="true"] { animation-play-state: paused; }
        @keyframes ledSpin { to { transform: rotate(360deg); } }

        .deck {
          position: relative;
          width: 100%;
          height: 100%;
          box-sizing: border-box;
          border-radius: 14px;
          background: #070b10;
          display: flex;
          align-items: center;
          justify-content: center;
          gap: clamp(18px, 4.2vw, 46px);
          padding: clamp(14px, 3vw, 28px) clamp(18px, 4vw, 36px);
          color: #ffffff;
          font-family: "Inter", "Segoe UI", system-ui, -apple-system, sans-serif;
          overflow: hidden;
        }

        /* Blurred Album-Art + Fluid Chameleon Aurora Mesh */
        .art-backdrop {
          position: absolute;
          inset: -25%;
          background-size: cover;
          background-position: center;
          filter: blur(42px) saturate(1.9) brightness(0.38);
          transform: scale(1.18);
          opacity: 0.85;
          transition: background-image 0.8s ease;
          z-index: 0;
        }
        .aurora {
          position: absolute;
          inset: 0;
          background:
            radial-gradient(circle at 22% 28%, color-mix(in srgb, var(--c1) 48%, transparent) 0%, transparent 58%),
            radial-gradient(circle at 80% 30%, color-mix(in srgb, var(--c2) 44%, transparent) 0%, transparent 56%),
            radial-gradient(circle at 58% 84%, color-mix(in srgb, var(--c3) 42%, transparent) 0%, transparent 60%);
          mix-blend-mode: screen;
          animation: auroraFloat 8s ease-in-out infinite alternate;
          z-index: 1;
        }
        @keyframes auroraFloat {
          from { transform: scale(1) translate3d(-2%, -1%, 0); }
          to   { transform: scale(1.09) translate3d(2%, 2%, 0); }
        }

        /* Turntable Platter + Tonearm */
        .platter-stage {
          position: relative;
          z-index: 2;
          flex: none;
          width: min(230px, 43%);
          aspect-ratio: 1 / 1;
          display: flex;
          align-items: center;
          justify-content: center;
        }
        .platter-glow {
          position: absolute;
          inset: -10%;
          border-radius: 50%;
          background: radial-gradient(circle, color-mix(in srgb, var(--c1) 52%, transparent), color-mix(in srgb, var(--c2) 28%, transparent) 55%, transparent 74%);
          filter: blur(16px);
          animation: pulseGlow 2.4s ease-in-out infinite alternate;
        }
        @keyframes pulseGlow {
          from { transform: scale(0.95); opacity: 0.7; }
          to   { transform: scale(1.06); opacity: 1; }
        }

        .disc {
          position: relative;
          width: 100%;
          height: 100%;
          border-radius: 50%;
          background:
            radial-gradient(circle, transparent 0 43%, rgba(0,0,0,0.85) 43.2% 45.5%, transparent 45.8%),
            repeating-radial-gradient(circle, #181c22 0 1.8px, #0a0d10 1.8px 4.2px);
          box-shadow:
            0 20px 48px rgba(0,0,0,0.78),
            0 0 0 2px rgba(255,255,255,0.12),
            0 0 28px color-mix(in srgb, var(--c1) 38%, transparent);
          animation: vinylSpin 4.8s linear infinite;
          display: flex;
          align-items: center;
          justify-content: center;
        }
        .disc[data-paused="true"] { animation-play-state: paused; }
        @keyframes vinylSpin { to { transform: rotate(360deg); } }

        /* Center Album-Art Label inside the Vinyl */
        .cover-label {
          width: 45%;
          height: 45%;
          border-radius: 50%;
          background-color: #16222a;
          background-image: linear-gradient(135deg, var(--c1), var(--c2), var(--c3));
          background-size: cover;
          background-position: center;
          box-shadow: 0 0 0 3px rgba(255,255,255,0.22), inset 0 0 14px rgba(0,0,0,0.45);
          position: relative;
          display: flex;
          align-items: center;
          justify-content: center;
        }
        /* Authentic Vinyl Spindle Hole */
        .spindle {
          width: 15%;
          height: 15%;
          border-radius: 50%;
          background: #06090d;
          box-shadow: 0 0 0 2.5px rgba(255,255,255,0.55);
        }

        /* Stationary Anisotropic Light Sheen across Grooves */
        .sheen {
          position: absolute;
          inset: 0;
          border-radius: 50%;
          pointer-events: none;
          background: conic-gradient(
            from 32deg,
            transparent 0deg,
            rgba(255,255,255,0.16) 22deg,
            transparent 48deg,
            transparent 180deg,
            rgba(255,255,255,0.14) 202deg,
            transparent 230deg
          );
        }

        /* Minimalist Pivoting Metallic Tonearm */
        .tonearm {
          position: absolute;
          top: -4%;
          right: -6%;
          width: 34%;
          height: 68%;
          pointer-events: none;
          transform-origin: 78% 14%;
          transform: rotate(20deg);
          transition: transform 0.55s cubic-bezier(0.22, 1, 0.36, 1);
          filter: drop-shadow(0 6px 10px rgba(0,0,0,0.65));
        }
        .tonearm[data-paused="true"] {
          transform: rotate(2deg);
        }

        /* Track Info & Reactive Equalizer Column */
        .meta {
          position: relative;
          z-index: 2;
          min-width: 0;
          max-width: 410px;
          display: flex;
          flex-direction: column;
          gap: 7px;
        }
        .pill-row {
          display: flex;
          align-items: center;
          flex-wrap: wrap;
          gap: 6px;
        }
        .badge {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          padding: 4px 11px;
          border-radius: 999px;
          font-size: 10.5px;
          font-weight: 750;
          letter-spacing: 0.07em;
          text-transform: uppercase;
          background: rgba(255,255,255,0.11);
          border: 1px solid color-mix(in srgb, var(--c1) 65%, rgba(255,255,255,0.25));
          color: #ffffff;
          backdrop-filter: blur(10px);
        }
        .led-dot {
          width: 7px;
          height: 7px;
          border-radius: 50%;
          background: var(--c1);
          box-shadow: 0 0 10px var(--c1);
        }
        .title {
          font-size: clamp(16px, 2.2vw, 23px);
          font-weight: 800;
          line-height: 1.22;
          letter-spacing: -0.025em;
          text-shadow: 0 2px 14px rgba(0,0,0,0.55);
          display: -webkit-box;
          -webkit-line-clamp: 2;
          -webkit-box-orient: vertical;
          overflow: hidden;
        }
        .artist {
          font-size: 13px;
          font-weight: 600;
          color: rgba(255,255,255,0.76);
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }

        /* Chameleon Gradient Spectrum Wave */
        .bars {
          display: flex;
          align-items: flex-end;
          gap: 4px;
          height: 24px;
          margin: 3px 0;
        }
        .bars i {
          display: block;
          width: 4.5px;
          border-radius: 99px;
          background: linear-gradient(to top, var(--c2), var(--c1), var(--c3));
          box-shadow: 0 0 10px color-mix(in srgb, var(--c1) 50%, transparent);
          animation: eqBounce 0.82s ease-in-out infinite alternate;
        }
        .bars[data-paused="true"] i {
          animation-play-state: paused;
          height: 4px !important;
        }
        .bars i:nth-child(1){height:10px;animation-delay:.00s}
        .bars i:nth-child(2){height:21px;animation-delay:.12s}
        .bars i:nth-child(3){height:15px;animation-delay:.26s}
        .bars i:nth-child(4){height:24px;animation-delay:.08s}
        .bars i:nth-child(5){height:13px;animation-delay:.22s}
        .bars i:nth-child(6){height:20px;animation-delay:.36s}
        .bars i:nth-child(7){height:9px;animation-delay:.18s}
        .bars i:nth-child(8){height:22px;animation-delay:.31s}
        .bars i:nth-child(9){height:14px;animation-delay:.14s}
        .bars i:nth-child(10){height:18px;animation-delay:.28s}
        .bars i:nth-child(11){height:11px;animation-delay:.06s}
        .bars i:nth-child(12){height:16px;animation-delay:.24s}
        @keyframes eqBounce {
          from { transform: scaleY(0.28); }
          to   { transform: scaleY(1); }
        }

        .time {
          font-family: "JetBrains Mono", "Cascadia Mono", Consolas, monospace;
          font-size: 12.5px;
          color: rgba(255,255,255,0.84);
        }
        .btns {
          display: flex;
          flex-wrap: wrap;
          gap: 7px;
          pointer-events: auto;
          margin-top: 4px;
        }
        button {
          border: 1px solid rgba(255,255,255,0.24);
          background: rgba(255,255,255,0.11);
          backdrop-filter: blur(12px);
          color: #ffffff;
          padding: 6px 12px;
          border-radius: 10px;
          font: 650 12px "Inter", "Segoe UI", system-ui, sans-serif;
          cursor: pointer;
          transition: transform 0.14s, background 0.18s, border-color 0.18s;
        }
        button.primary {
          background: linear-gradient(135deg, color-mix(in srgb, var(--c1) 82%, #000), color-mix(in srgb, var(--c2) 82%, #000));
          border-color: rgba(255,255,255,0.42);
          box-shadow: 0 6px 18px color-mix(in srgb, var(--c1) 36%, transparent);
        }
        button:hover {
          background: rgba(255,255,255,0.22);
          transform: translateY(-1px);
        }
      </style>

      <div class="ambilight-halo" id="halo"></div>
      <div class="led-frame">
        <div class="led-beam" id="beam"></div>
        <div class="deck">
          <div class="art-backdrop" id="backdrop"></div>
          <div class="aurora"></div>

          <div class="platter-stage">
            <div class="platter-glow"></div>
            <div class="disc" id="disc">
              <div class="cover-label" id="coverLabel">
                <div class="spindle"></div>
              </div>
            </div>
            <div class="sheen"></div>
            <svg class="tonearm" id="tonearm" viewBox="0 0 100 180" fill="none">
              <circle cx="78" cy="24" r="14" fill="#1e293b" stroke="rgba(255,255,255,0.45)" stroke-width="2.5"/>
              <circle cx="78" cy="24" r="5" fill="#e2e8f0"/>
              <path d="M78 24 L66 112 Q63 132 45 148" stroke="#cbd5e1" stroke-width="4.5" stroke-linecap="round"/>
              <rect x="34" y="143" width="16" height="10" rx="2.5" transform="rotate(-36 34 143)" fill="#f8fafc"/>
            </svg>
          </div>

          <div class="meta">
            <div class="pill-row">
              <span class="badge"><span class="led-dot"></span><span id="badgeText">CHAMELEON VINYL \xB7 AMBILIGHT LED</span></span>
            </div>
            <div class="title" id="title"></div>
            <div class="artist" id="artist"></div>
            <div class="bars" id="bars"><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i></div>
            <div class="time" id="clock">00:00</div>
            <div class="btns">
              <button class="primary" id="playBtn"></button>
              <button id="moodBtn"></button>
              <button id="exitBtn">${g?"\u2715 T\u1EAFt \u0110\u0129a nh\u1EA1c":"\u2715 Exit Vinyl"}</button>
            </div>
          </div>
        </div>
      </div>
    `;let j=s.getElementById("disc"),B=s.getElementById("tonearm"),H=s.getElementById("halo"),be=s.getElementById("beam"),ye=s.getElementById("coverLabel"),xe=s.getElementById("backdrop"),ve=s.getElementById("bars"),we=s.getElementById("title"),ke=s.getElementById("artist"),Ee=s.getElementById("clock"),ne=s.getElementById("playBtn"),oe=s.getElementById("moodBtn"),Me=s.getElementById("exitBtn"),ie="",G=0,U=["#ff4d79","#7c3aed","#06b6d4"],I=u=>{a.style.setProperty("--c1",u[0]),a.style.setProperty("--c2",u[1]),a.style.setProperty("--c3",u[2])},Te=async(u,$=!1)=>{let T=Date.now(),z=u.artwork!==ie;if(z){ie=u.artwork;let D=u.artwork?`url("${u.artwork.replace(/"/g,"%22")}")`:"";ye.style.backgroundImage=D||"linear-gradient(135deg, var(--c1), var(--c2), var(--c3))",xe.style.backgroundImage=D}if(h!==0){I(v[h].colors);return}($||z||o&&T-G>2200||G===0)&&(G=T,U=await pe(e,u.artwork,u.title+"|"+u.artist),h===0&&I(U))},w=()=>{if(!e.isConnected){K();return}let u=o?e.getBoundingClientRect():{left:0,top:0,width:0,height:0};if(o&&u.width>=160&&u.height>=120){let S=Math.max(120,u.height-(u.height>210?44:0));a.style.display="block",a.style.left=`${u.left}px`,a.style.top=`${u.top}px`,a.style.width=`${u.width}px`,a.style.height=`${S}px`}else{let S=Math.min(540,window.innerWidth-32);a.style.display="block",a.style.right="20px",a.style.bottom="84px",a.style.left="auto",a.style.top="auto",a.style.width=`${S}px`,a.style.height="248px"}let $=e.paused||e.ended;for(let S of[j,B,ve,H,be])S.setAttribute("data-paused",String($));let T=de(e);we.textContent=T.title,ke.textContent=T.artist,Te(T);let z=Number.isFinite(e.duration)&&e.duration>0?` / ${P(e.duration)}`:"",D=t.loopA!==null&&t.loopB!==null?` \xB7 \u{1F501} ${P(t.loopA)}\u2013${P(t.loopB)}`:"";Ee.textContent=`${P(e.currentTime)}${z} \xB7 ${e.playbackRate}\xD7${D}`,ne.textContent=$?g?"\u25B6 Ph\xE1t":"\u25B6 Play":g?"\u23F8 T\u1EA1m d\u1EEBng":"\u23F8 Pause",oe.textContent=v[h].name};ne.onclick=u=>{u.stopPropagation(),e.paused?e.play().catch(()=>{}):e.pause(),w()},oe.onclick=u=>{u.stopPropagation(),h=(h+1)%v.length,I(h===0?U:v[h].colors),w()},Me.onclick=u=>{u.stopPropagation(),K()};let Le=window.setInterval(w,260);window.addEventListener("scroll",w,!0),window.addEventListener("resize",w);function K(){clearInterval(Le),window.removeEventListener("scroll",w,!0),window.removeEventListener("resize",w),a.remove(),o&&(e.style.opacity=i),t.vinyl=!1,t.vinylHost=void 0,t.vinylClean=void 0}t.vinyl=!0,t.vinylHost=a,t.vinylClean=K,document.documentElement.append(a),w()}function ge(e){if(!(e instanceof HTMLVideoElement)||!e.videoWidth||!e.videoHeight)throw Error("unsupported");let t=document.createElement("canvas");t.width=e.videoWidth,t.height=e.videoHeight;let o=t.getContext("2d");if(!o)throw Error("unsupported");o.drawImage(e,0,0,t.width,t.height);let i;try{i=t.toDataURL("image/png")}catch{throw Error("protected")}let a=P(e.currentTime).replace(/:/g,"m")+"s",s=document.createElement("a");s.href=i,s.download=`khietlabs-frame-${a}.png`,s.click()}document.addEventListener("timeupdate",e=>{if(!(e.target instanceof HTMLMediaElement))return;let t=c.get(e.target);t&&t.loopA!==null&&t.loopB!==null&&t.loopB>t.loopA+.25&&e.target.currentTime>=t.loopB&&(e.target.currentTime=t.loopA)},!0);async function A(e,t){if(M())throw Error("excluded");let o=N(e);if(t.op==="speed"&&L(t.value,.25,4))e.playbackRate=t.value;else if(t.op==="volume"&&L(t.value,0,1))e.volume=t.value,t.value>0&&(e.muted=!1);else if(t.op==="mute")e.muted=!e.muted;else if(t.op==="pip"&&e instanceof HTMLVideoElement)document.pictureInPictureElement===e?await document.exitPictureInPicture():await e.requestPictureInPicture();else if(t.op==="vinyl")me(e);else if(t.op==="cinema")ue(e);else if(t.op==="markA")o.loopA=Math.round(e.currentTime*10)/10,o.loopB!==null&&o.loopB<=o.loopA+.25&&(o.loopB=null);else if(t.op==="markB"){let i=Math.round(e.currentTime*10)/10;o.loopA===null&&(o.loopA=Math.max(0,i-5)),i>o.loopA+.25&&(o.loopB=i)}else if(t.op==="clearLoop")o.loopA=null,o.loopB=null;else if(t.op==="snapshot")ge(e);else if(t.op==="play")if(e.paused){let i;try{await Promise.race([e.play(),new Promise((a,s)=>{i=window.setTimeout(()=>{e.pause(),s(Error("timeout"))},4e3)})])}finally{clearTimeout(i)}}else e.pause();else if(t.op==="seek"&&L(t.value,-60,60)&&e.seekable.length){let i=e.seekable.length-1;for(;i>0&&e.currentTime<e.seekable.start(i);)i--;e.currentTime=Math.max(e.seekable.start(i),Math.min(e.seekable.end(i),e.currentTime+t.value))}else throw Error("unsupported");return l.set(e,Date.now()),C(e)}let he=e=>e instanceof Element&&(e.matches("video,audio")||!!e.querySelector("video,audio"));function ee(e){let t=new MutationObserver(o=>{o.some(i=>[...i.addedNodes,...i.removedNodes].some(he))&&e()});return t.observe(document.documentElement,{subtree:!0,childList:!0}),t}let F;function W(){if(f.overlay&&!M()?F??=ee(W):(F?.disconnect(),F=void 0),!f.overlay||M()||!E().length){m?.remove(),m=void 0;return}if(m?.isConnected)return;m=document.createElement("div"),m.style.cssText="all:initial!important;position:fixed!important;bottom:16px!important;right:16px!important;z-index:2147483646!important";let e=m.attachShadow({mode:"closed"}),t=document.createElement("div");t.style.cssText="display:flex;align-items:center;gap:4px;padding:5px 7px;border-radius:999px;background:rgba(8,14,20,0.92);border:1px solid rgba(255,255,255,0.22);box-shadow:0 10px 28px rgba(0,0,0,0.5);color:white;font:600 12.5px system-ui,sans-serif;backdrop-filter:blur(10px)";let o=_(f,navigator.language)==="vi",i="min-width:28px;height:28px;padding:0 7px;border:0;border-radius:999px;background:rgba(255,255,255,0.1);color:white;font:inherit;cursor:pointer";for(let[a,s]of[["\u2212",-.25],["1\xD7",0],["+",.25]]){let g=document.createElement("button");g.textContent=a,g.title=s===0?o?"T\u1ED1c \u0111\u1ED9 1\xD7":"Reset 1\xD7":s>0?o?"Nhanh h\u01A1n":"Faster":o?"Ch\u1EADm h\u01A1n":"Slower",g.style.cssText=i,g.onclick=()=>{let h=O();h&&A(h,{op:"speed",value:s===0?1:Math.max(.25,Math.min(4,h.playbackRate+s))}).catch(()=>{})},t.append(g)}for(let[a,s,g]of[["\u{1F4BF}","vinyl",o?"\u0110\u0129a nh\u1EA1c LED h\xF2a m\xE0u":"Chameleon LED Vinyl"],["\u{1F319}","cinema",o?"T\u1EAFt \u0111\xE8n R\u1EA1p phim":"Cinema Dimmer"]]){let h=document.createElement("button");h.textContent=a,h.title=g,h.style.cssText=i,h.onclick=()=>{let v=O();v&&A(v,{op:s}).catch(()=>{})},t.append(h)}e.append(t),document.documentElement.append(m)}async function te(){let e=++X,{settings:t}=await chrome.storage.local.get("settings");if(e!==X)return;let o=V(f,location.origin),i=e===1;try{f=t===void 0?R():se(t)}catch{f=R()}let a=V(f,location.origin);(i||o?.speed!==a?.speed||o?.volume!==a?.volume)&&E().forEach(Z),m?.remove(),m=void 0,W()}let fe=te();chrome.storage.onChanged.addListener((e,t)=>{t==="local"&&e.settings&&te()}),document.addEventListener("loadedmetadata",e=>{e.target instanceof HTMLMediaElement&&(Z(e.target),W())},!0),document.addEventListener("play",e=>{e.target instanceof HTMLMediaElement&&l.set(e.target,Date.now())},!0),document.addEventListener("encrypted",e=>{e.target instanceof HTMLMediaElement&&(b.add(e.target),chrome.runtime.sendMessage({to:"worker",op:"protected"}).catch(()=>{}))},!0),document.addEventListener("keydown",e=>{if(!f.shortcuts||M()||!e.isTrusted||e.defaultPrevented||e.isComposing||e.ctrlKey||e.metaKey||!e.altKey||!e.shiftKey||e.composedPath().some(i=>i instanceof HTMLElement&&(i.isContentEditable||i.matches("input,textarea,select,button,[role=textbox],[role=combobox],[role=slider]"))))return;let t=e.code==="ArrowUp"?.25:e.code==="ArrowDown"?-.25:0;if(!t&&e.code!=="Digit0")return;let o=O();o&&(e.preventDefault(),A(o,{op:"speed",value:t?Math.min(4,Math.max(.25,o.playbackRate+t)):1}).catch(()=>{}))}),chrome.runtime.onConnect.addListener(e=>{if(e.name!=="watch-media")return;let t=0,o=()=>{t||(t=window.setTimeout(()=>{t=0,e.postMessage({players:M()?[]:E().map(C)})},60))},i=["ratechange","volumechange","playing","pause","ended","loadedmetadata","emptied","encrypted"];for(let s of i)document.addEventListener(s,o,!0);let a=ee(o);e.onDisconnect.addListener(()=>{a.disconnect(),clearTimeout(t);for(let s of i)document.removeEventListener(s,o,!0)})}),chrome.runtime.onMessage.addListener((e,t,o)=>{if(e.to==="player")return fe.then(async()=>{if(e.op==="list")return M()?[]:E().map(C);let i=E().find(a=>r.get(a)===e.id);if(!i)throw Error("gone");return A(i,e.action)}).then(i=>o({ok:!0,value:i}),()=>o({ok:!1})),!0})}Pe();})();
