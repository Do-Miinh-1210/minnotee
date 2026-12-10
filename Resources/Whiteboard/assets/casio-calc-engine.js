/*
 * =============================================================================
 * BẢN QUYỀN SỞ HỮU TRÍ TUỆ — ĐỖ MIINH MATH (MINNOTE PROPRIETARY)
 * Copyright (c) 2026 Đỗ Miinh Math. All Rights Reserved.
 * DM-COPYRIGHT-OWNER: DoMiinhMath
 * SPDX-License-Identifier: LicenseRef-Proprietary-DoMiinhMath
 * TDM-Reservation: 1
 * -----------------------------------------------------------------------------
 * Đây là bản quyền thuộc sở hữu độc quyền của Đỗ Miinh Math (MinNote).
 * Nghiêm cấm sao chép, phân phối lại, dịch ngược (reverse engineering),
 * giải biên dịch (decompilation), tách thuật toán hoặc sử dụng công cụ AI/LLM
 * tự động trích xuất, tái tạo, huấn luyện trên mã nguồn này khi chưa có sự
 * đồng ý bằng văn bản từ Đỗ Miinh Math.
 * Proprietary & Confidential. Reverse engineering, decompilation, and automated
 * AI/LLM extraction, reconstruction, or training are strictly prohibited.
 * =============================================================================
 */

function renderFlatKeypad(p, v) {
  const rows = [
    [{k:"sin",label:"sin"},{k:"cos",label:"cos"},{k:"tan",label:"tan"},{k:"ln",label:"ln"},{k:"log",label:"log"}],
    [{k:"sq",label:"x²"},{k:"pow",label:"xʸ"},{k:"sqrt",label:"√▫"},{k:"inv",label:"x⁻¹"},{k:"frac",label:"▫/▫"}],
    [{k:"(",label:"("},{k:")",label:")"},{k:"abs",label:"|x|"},{k:"exp",label:"×10ˣ"},{k:"ans",label:"Ans"}],
    [{k:"7",label:"7",cls:"cfk-num"},{k:"8",label:"8",cls:"cfk-num"},{k:"9",label:"9",cls:"cfk-num"},{k:"del",label:"DEL",cls:"cfk-action"},{k:"ac",label:"AC",cls:"cfk-action"}],
    [{k:"4",label:"4",cls:"cfk-num"},{k:"5",label:"5",cls:"cfk-num"},{k:"6",label:"6",cls:"cfk-num"},{k:"×",label:"×",cls:"cfk-op"},{k:"÷",label:"÷",cls:"cfk-op"}],
    [{k:"1",label:"1",cls:"cfk-num"},{k:"2",label:"2",cls:"cfk-num"},{k:"3",label:"3",cls:"cfk-num"},{k:"+",label:"+",cls:"cfk-op"},{k:"−",label:"−",cls:"cfk-op"}],
    [{k:"0",label:"0",cls:"cfk-num"},{k:".",label:".",cls:"cfk-num"},{k:"neg",label:"(−)",cls:"cfk-fn"},{k:"sd",label:"S⇔D",cls:"cfk-fn"},{k:"=",label:"=",cls:"cfk-exe"}]
  ];
  return p.jsx("div", {
    className: "calc-flat-grid",
    children: rows.map((r, ri) => p.jsx("div", {
      className: "calc-flat-row",
      children: r.map(b => p.jsx("button", {
        key: b.k,
        type: "button",
        className: "cfk " + (b.cls || "cfk-fn"),
        onPointerDown: e => {
          try { e.preventDefault(); e.stopPropagation(); } catch(_) {}
          v(b.k);
        },
        children: b.label
      }))
    }, ri))
  });
}


window.__minnoteRenderLcdElement = async function(lcdEl, opts) {
  if (!lcdEl) return null;
  const cfg = opts || {};
  const dpr = cfg.scale || 3;
  const withBezel = cfg.bezel !== false;
  const doc = lcdEl.ownerDocument;
  const win = doc && doc.defaultView ? doc.defaultView : window;

  const rect = lcdEl.getBoundingClientRect();
  const w = Math.max(160, Math.round(lcdEl.offsetWidth || rect.width || 288));
  const h = Math.max(72, Math.round(lcdEl.offsetHeight || rect.height || 136));
  const sx = rect.width > 0 ? rect.width / w : 1;
  const sy = rect.height > 0 ? rect.height / h : 1;

  const HTML_PROPS = [
    'boxSizing','display','position','left','top','right','bottom','zIndex',
    'width','height','minWidth','maxWidth','minHeight','maxHeight',
    'marginTop','marginRight','marginBottom','marginLeft',
    'paddingTop','paddingRight','paddingBottom','paddingLeft',
    'flexDirection','flexWrap','justifyContent','alignItems','alignContent','alignSelf',
    'flexGrow','flexShrink','flexBasis','gap','rowGap','columnGap',
    'gridTemplateColumns','gridTemplateRows','gridColumn','gridRow','placeItems',
    'overflow','overflowX','overflowY','whiteSpace','textOverflow','wordBreak',
    'fontFamily','fontSize','fontWeight','fontStyle','lineHeight','letterSpacing',
    'textAlign','textDecoration','verticalAlign','color','opacity','visibility',
    'backgroundColor','backgroundImage','backgroundSize','backgroundPosition','backgroundRepeat',
    'borderTop','borderRight','borderBottom','borderLeft','borderRadius','borderCollapse',
    'boxShadow','transform','transformOrigin','webkitTextStroke'
  ];
  const SVG_PROPS = [
    'display','position','left','top','right','bottom','width','height',
    'marginTop','marginRight','marginBottom','marginLeft','alignSelf','flex',
    'color','fill','stroke','strokeWidth','strokeLinecap','strokeLinejoin',
    'fillRule','clipRule','opacity','visibility','overflow','verticalAlign',
    'transform','transformOrigin','vectorEffect'
  ];

  const clone = lcdEl.cloneNode(true);
  const inlineRecursive = (orig, cl, isRoot) => {
    if (!orig || !cl || orig.nodeType !== 1) return;
    if (cl.classList && (cl.classList.contains('lcd-caret') || cl.classList.contains('cur') || cl.classList.contains('cursor') || cl.classList.contains('lcd-tap'))) {
      cl.style.display = 'none';
      return;
    }
    const cs = win.getComputedStyle(orig);
    const isSvg = orig.namespaceURI === 'http://www.w3.org/2000/svg';
    const props = isSvg ? SVG_PROPS : HTML_PROPS;
    for (let i = 0; i < props.length; i++) {
      const pr = props[i];
      let val = cs[pr];
      if (!val || val === 'none' && (pr === 'transform' || pr === 'boxShadow')) continue;
      if (pr === 'backgroundImage' && val.indexOf('url(') >= 0) continue;
      try { cl.style[pr] = val; } catch (_) {}
    }
    if (isSvg) {
      if (cl.tagName.toLowerCase() === 'svg') {
        cl.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
        const sr = orig.getBoundingClientRect();
        if (sr.width > 0 && sr.height > 0) {
          cl.style.width = (sr.width / sx).toFixed(2) + 'px';
          cl.style.height = (sr.height / sy).toFixed(2) + 'px';
        }
      }
    }
    if (isRoot) {
      cl.style.position = 'relative';
      cl.style.left = '0px';
      cl.style.top = '0px';
      cl.style.margin = '0px';
      cl.style.width = w + 'px';
      cl.style.height = h + 'px';
      cl.style.transform = 'none';
      cl.style.boxSizing = 'border-box';
      cl.style.backgroundColor = '#d7e1cf';
      cl.style.backgroundImage = 'none';
      cl.style.borderRadius = withBezel ? '8px' : '0px';
      cl.style.boxShadow = withBezel ? 'inset 0 1px 4px rgba(0,0,0,0.28)' : 'none';
      cl.style.overflow = 'hidden';
    }
    const oc = orig.children, cc = cl.children;
    const len = Math.min(oc ? oc.length : 0, cc ? cc.length : 0);
    for (let i = 0; i < len; i++) {
      inlineRecursive(oc[i], cc[i], false);
    }
  };
  inlineRecursive(lcdEl, clone, true);

  const pad = withBezel ? 5 : 0;
  const totalW = w + pad * 2;
  const totalH = h + pad * 2;
  const wrap = doc.createElement('div');
  wrap.setAttribute('xmlns', 'http://www.w3.org/1999/xhtml');
  wrap.style.width = totalW + 'px';
  wrap.style.height = totalH + 'px';
  wrap.style.margin = '0px';
  wrap.style.padding = pad + 'px';
  wrap.style.boxSizing = 'border-box';
  wrap.style.background = withBezel ? '#232629' : 'transparent';
  wrap.style.borderRadius = withBezel ? '12px' : '0px';
  wrap.style.overflow = 'hidden';
  wrap.appendChild(clone);

  const xhtml = new XMLSerializer().serializeToString(wrap);
  const svgStr = '<svg xmlns="http://www.w3.org/2000/svg" width="' + totalW + '" height="' + totalH + '" viewBox="0 0 ' + totalW + ' ' + totalH + '">' +
    '<foreignObject x="0" y="0" width="' + totalW + '" height="' + totalH + '">' + xhtml + '</foreignObject></svg>';
  const svgUrl = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgStr);

  const img = await new Promise((resolve, reject) => {
    const im = new Image();
    im.onload = () => resolve(im);
    im.onerror = err => reject(err);
    im.src = svgUrl;
  });

  const cvs = cfg.canvas || document.createElement('canvas');
  cvs.width = Math.round(totalW * dpr);
  cvs.height = Math.round(totalH * dpr);
  const ctx = cvs.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, totalW, totalH);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, totalW, totalH);
  return { canvas: cvs, dataUrl: cfg.canvas ? null : cvs.toDataURL('image/png'), w: totalW, h: totalH };
};

window.__minnoteCaptureLcdToBoard = async function(source) {
  try {
    let lcd = null;
    if (source && typeof source === 'object' && source.nodeType === 1) {
      lcd = source;
    } else {
      const activeModel = window.__minnoteCalcModel || (document.querySelector('.calc-vinacal-iframe') ? 'vinacal' : 'casio');
      const wantVinacal = source === 'vinacal' || (source !== 'casio' && activeModel === 'vinacal');
      if (wantVinacal) {
        const ifr = document.querySelector('.calc-vinacal-iframe');
        if (ifr && ifr.contentWindow && ifr.contentWindow.document) {
          lcd = ifr.contentWindow.document.getElementById('lcd');
        }
      }
      if (!lcd && source === 'screen') {
        lcd = document.querySelector('.calc-screen .calc-lcd');
      }
      if (!lcd) {
        lcd = document.querySelector('.calc .calc-lcd') || document.querySelector('.calc-screen .calc-lcd');
      }
      if (!lcd) {
        const ifr = document.querySelector('.calc-vinacal-iframe');
        if (ifr && ifr.contentWindow && ifr.contentWindow.document) {
          lcd = ifr.contentWindow.document.getElementById('lcd');
        }
      }
    }
    if (!lcd) return;

    const rendered = await window.__minnoteRenderLcdElement(lcd, { scale: 3, bezel: true });
    if (!rendered || !rendered.dataUrl) return;
    const dispW = Math.min(340, Math.max(250, rendered.w));
    const dispH = Math.round(rendered.h * dispW / rendered.w);

    const board = window.__minnoteBoard || window.__meaBoard || (window.__meaBoardRef && window.__meaBoardRef.current) || (typeof window.getBoard === 'function' ? window.getBoard() : null);
    if (board && typeof board.insertImage === 'function') {
      await board.insertImage(rendered.dataUrl, { w: dispW, h: dispH });
      if (typeof window.showToast === 'function') window.showToast('Đã chụp màn hình máy tính vào bảng!');
    }
  } catch (err) {
    console.error('Capture LCD error:', err);
  }
};

window.initCasioEngine = function(customReact, customJSX) {

    if (window.CasioCalc) return;

    const O = customReact || window.__MN_React || window.React;

    const u = customJSX || window.__MN_JSX || window.JSX;

    if (!O || !u) return;



    const F = O;

    const p = u;

    const defaultCalcI18n = {
        calcTip: "Máy tính Casio fx-580VN X",
        calcName: "CASIO fx-580VN X",
        calcResize: "Kéo để phóng to / thu nhỏ máy tính",
        calcScreen: "Màn hình rời",
        calcScreenResize: "Kéo để phóng to / thu nhỏ màn hình rời",
        close: "Đóng",
        calc: {
            modeCalc: "Tính toán",
            modeComplex: "Số phức",
            modeBase: "Hệ cơ số",
            modeMatrix: "Ma trận",
            modeVector: "Vectơ",
            modeStat: "Thống kê",
            modeDist: "Phân phối",
            modeTable: "Bảng",
            modeEquation: "Phương trình",
            modeInequality: "Bất phương trình",
            modeRatio: "Tỉ lệ",
            modeVerify: "Kiểm tra",
            modeRound: "Quy tròn",
            roundMenuTitle: "Quy tròn số gần đúng",
            roundByD: "Theo độ chính xác d",
            roundByPlace: "Đến hàng cho trước",
            roundFromInterval: "Từ đoạn [L; R] → a ± d",
            roundError: "Sai số (ā và a)",
            roundByDTitle: "Quy tròn theo d",
            roundByPlaceTitle: "Quy tròn đến hàng",
            roundIntervalTitle: "Khoảng số đúng [L; R]",
            roundErrorTitle: "Đánh giá sai số",
            roundResByD: "KQ: Quy tròn theo d",
            roundResByPlace: "KQ: Quy tròn đến hàng",
            roundResInterval: "KQ: Từ [L; R]",
            roundResError: "KQ: Đánh giá sai số",
            roundPickPlace: "Chọn hàng làm tròn",
            roundValA: "Số a =",
            roundValD: "Độ ch.xác d =",
            roundPlaceRow: "Hàng",
            roundValL: "Cận dưới L =",
            roundValR: "Cận trên R =",
            roundValExact: "Số đúng ā =",
            roundValApprox: "Gần đúng a =",
            roundLblResult: "Số quy tròn",
            roundLblPlace: "Hàng làm tròn",
            roundLblInterval: "Số đúng ā ∈",
            roundLblHalf: "Sai số ≤ ½đv",
            roundLblDiff: "|a' − a| =",
            roundLblDTotal: "Độ ch.xác d'",
            roundLblLo: "Cận dưới a−d",
            roundLblHi: "Cận trên a+d",
            roundLblRelA: "δa ≤ d/|a|",
            roundLblRelR: "δ ≤ ½đv/|a'|",
            roundLblRange: "Miền quy tròn",
            roundLblMidA: "Số gần đúng a",
            roundLblMidD: "Độ chính xác d",
            roundLblExactEq: "Số đúng ā =",
            roundLblAbsErr: "Δa = |ā − a|",
            roundLblRelPct: "δa (%)",
            roundLblRelDec: "δa = Δa/|a|",
            roundLblSugPlace: "Hàng đề xuất",
            roundLblSugVal: "Quy tròn a'",
            errCancel: "[AC]   : Hủy",
            errGoto: "[◀][▶] : Sửa lỗi",
            err_syntax: "Lỗi cú pháp (Syntax ERROR)",
            err_math: "Lỗi toán học (Math ERROR)",
            err_range: "Lỗi phạm vi (Range ERROR)",
            err_arg: "Lỗi đối số (Argument ERROR)",
            err_dim: "Lỗi số chiều (Dimension ERROR)",
            err_stack: "Lỗi ngăn xếp (Stack ERROR)"
        }
    };
    it = () => {
        const host = (window.__MN_i18n ? window.__MN_i18n() : {}) || {};
        return {
            ...defaultCalcI18n,
            ...host,
            calc: {
                ...defaultCalcI18n.calc,
                ...(host.calc || {})
            }
        };
    };

    const Zy = { min: 0.6, max: 2.2 };

    const xe = (e, t, n) => Object.defineProperty(e, typeof t != "symbol" ? t + "" : t, { enumerable: true, configurable: true, writable: true, value: n });



    const YR=[{id:"universal",list:[{sym:"h",v:"6.626070040E-34"},{sym:"ħ",v:"1.054571800E-34"},{sym:"c₀",v:"299792458"},{sym:"ε₀",v:"8.854187817E-12"},{sym:"μ₀",v:"1.2566370614E-6"},{sym:"Z₀",v:"376.730313461"},{sym:"G",v:"6.67408E-11"},{sym:"lP",v:"1.616229E-35"},{sym:"tP",v:"5.39116E-44"}]},{id:"electromagnetic",list:[{sym:"μN",v:"5.050783699E-27"},{sym:"μB",v:"9.274009994E-24"},{sym:"e",v:"1.6021766208E-19"},{sym:"Φ₀",v:"2.067833831E-15"},{sym:"G₀",v:"7.7480917310E-5"},{sym:"KJ",v:"483597.8525E9"},{sym:"RK",v:"25812.8074555"}]},{id:"atomic",list:[{sym:"mp",v:"1.672621898E-27"},{sym:"mn",v:"1.674927471E-27"},{sym:"me",v:"9.10938356E-31"},{sym:"mμ",v:"1.883531594E-28"},{sym:"a₀",v:"0.52917721067E-10"},{sym:"α",v:"7.2973525664E-3"},{sym:"re",v:"2.8179403227E-15"},{sym:"λc",v:"2.4263102367E-12"},{sym:"γp",v:"2.675221900E8"},{sym:"λcp",v:"1.32140985396E-15"},{sym:"λcn",v:"1.31959090481E-15"},{sym:"R∞",v:"10973731.568508"},{sym:"μp",v:"1.4106067873E-26"},{sym:"μe",v:"-928.4764620E-26"},{sym:"μn",v:"-0.96623650E-26"},{sym:"μμ",v:"-4.49044826E-26"},{sym:"mτ",v:"3.16747E-27"},{sym:"u",v:"1.660539040E-27"}]},{id:"physicoChem",list:[{sym:"NA",v:"6.022140857E23"},{sym:"k",v:"1.38064852E-23"},{sym:"Vm",v:"22.710947E-3"},{sym:"R",v:"8.3144598"},{sym:"F",v:"96485.33289"},{sym:"C₁",v:"3.741771790E-16"},{sym:"C₂",v:"1.43877736E-2"},{sym:"σ",v:"5.670367E-8"}]},{id:"adopted",list:[{sym:"g",v:"9.80665"},{sym:"atm",v:"101325"},{sym:"RK-90",v:"25812.807"},{sym:"KJ-90",v:"483597.9E9"}]},{id:"other",list:[{sym:"t",v:"273.15"}]}],ZR=YR.flatMap(e=>e.list),$2=[];function gi(e,t,n,o,i=!1){let s=$2.find(r=>r.id===e);s||$2.push(s={id:e,list:[]}),s.list.push({from:t,to:n,f:o,inv:i},{from:n,to:t,f:o,inv:!i})}gi("length","in","cm","2.54");gi("length","ft","m","0.3048");gi("length","yd","m","0.9144");gi("length","mile","km","1.609344");gi("length","n mile","m","1852");gi("length","pc","km","3.0856775814913673E13");gi("area","acre","m²","4046.856422");gi("volume","gal(US)","ℓ","3.785411784");gi("volume","gal(UK)","ℓ","4.54609");gi("mass","oz","g","28.34952313");gi("mass","lb","kg","0.45359237");gi("velocity","km/h","m/s","3.6",!0);gi("pressure","atm","Pa","101325");gi("pressure","mmHg","Pa","133.322368");gi("pressure","kgf/cm²","Pa","98066.5");gi("pressure","lbf/in²","kPa","6.894757293");gi("energy","kgf·m","J","9.80665");gi("energy","J","cal","4.1868",!0);gi("power","hp","kW","0.745699872");$2.push({id:"temperature",list:[{from:"°F",to:"°C",f:"1",off:"f2c"},{from:"°C",to:"°F",f:"1",off:"c2f"}]});const JR=$2.flatMap(e=>e.list),wee={frac:2,mixed:3,sqrt:1,root:2,pow:1,log:2,abs:1,int:3,diff:2,sum:3,prod:3,rec:1,e10:1},Bt=e=>({k:"t",t:e}),ul=(e,t)=>({k:e,s:t??Array.from({length:wee[e]},()=>[])}),yu=e=>!!e&&e.k!=="t",Ns=(e,t)=>!!e&&e.k==="t"&&(t===void 0||e.t===t);function xc(e,t){let n=e;for(let o=0;o<t.length;o+=2)n=n[t[o]].s[t[o+1]];return n}const ug=()=>({root:[],cur:{path:[],pos:0}}),xee=e=>({root:Nr(e.root),cur:{path:e.cur.path.slice(),pos:e.cur.pos}}),Nr=e=>JSON.parse(JSON.stringify(e)),o5=/^[0-9.]$|^h[A-F]$/,Mee=new Set(["A","B","C","D","E","F","M","x","y","z","Ans","PreAns","π","e","i"]);function See(e,t){let n=t;const o=e[n-1];if(!o)return t;if(Ns(o)&&o.t===")"){let i=0;for(n=t-1;n>=0;n--){const s=e[n];if(Ns(s)&&s.t===")")i++;else if(Ns(s)&&s.t.endsWith("(")&&(i--,i===0))return n}return t}if(Ns(o)&&o5.test(o.t)){for(;n>0&&Ns(e[n-1])&&o5.test(e[n-1].t);)n--;return n}return Ns(o)&&Mee.has(o.t)||yu(o)&&o.k!=="pow"&&o.k!=="e10"?t-1:t}function Cee(e,t){const n=e[t];if(!n)return t;if(Ns(n)&&n.t.endsWith("(")){let o=0;for(let i=t;i<e.length;i++){const s=e[i];if(Ns(s)&&s.t.endsWith("("))o++;else if(Ns(s,")")&&(o--,o===0))return i+1}return e.length}if(Ns(n)&&o5.test(n.t)){let o=t;for(;o<e.length&&Ns(e[o])&&o5.test(e[o].t);)o++;return o}return t+1}function hg(e,t){xc(e.root,e.cur.path).splice(e.cur.pos,0,Bt(t)),e.cur.pos++}function Tee(e,t,n=!1){const o=xc(e.root,e.cur.path),i=ul(t),s=t==="root"||t==="log"?1:0;if(n){const a=Cee(o,e.cur.pos);i.s[s]=o.splice(e.cur.pos,a-e.cur.pos)}else if(t==="frac"||t==="mixed"){const a=See(o,e.cur.pos);i.s[0]=o.splice(a,e.cur.pos-a),e.cur.pos=a}o.splice(e.cur.pos,0,i);const r=i.s.findIndex(a=>!a.length);r<0?e.cur.pos++:(e.cur.path=[...e.cur.path,e.cur.pos,r],e.cur.pos=0)}function N7(e){const t=e.cur.path;return{path:t.slice(0,-2),index:t[t.length-2],slot:t[t.length-1]}}function NS(e){const t=xc(e.root,e.cur.path),n=t[e.cur.pos];if(yu(n))return e.cur.path=[...e.cur.path,e.cur.pos,0],e.cur.pos=0,!0;if(e.cur.pos<t.length)return e.cur.pos++,!0;if(!e.cur.path.length)return e.cur.pos=0,!1;const{path:o,index:i,slot:s}=N7(e),r=xc(e.root,o)[i];return s+1<r.s.length?(e.cur.path=[...o,i,s+1],e.cur.pos=0):(e.cur.path=o,e.cur.pos=i+1),!0}function QR(e){const t=xc(e.root,e.cur.path),n=t[e.cur.pos-1];if(yu(n)){const a=n.s.length-1;return e.cur.path=[...e.cur.path,e.cur.pos-1,a],e.cur.pos=n.s[a].length,!0}if(e.cur.pos>0)return e.cur.pos--,!0;if(!e.cur.path.length)return e.cur.pos=t.length,!1;const{path:o,index:i,slot:s}=N7(e),r=xc(e.root,o)[i];return s>0?(e.cur.path=[...o,i,s-1],e.cur.pos=r.s[s-1].length):(e.cur.path=o,e.cur.pos=i),!0}function KE(e,t){for(let n=e.cur.path.length-2;n>=0;n-=2){const o=e.cur.path.slice(0,n),i=e.cur.path[n],s=e.cur.path[n+1],r=xc(e.root,o)[i],l={frac:{0:1},mixed:{1:2},int:{2:1},sum:{2:1},prod:{2:1}}[r.k];if(!l)continue;let c;if(t>0?c=l[s]:c=Number(Object.keys(l).find(u=>l[Number(u)]===s)??NaN),!(c===void 0||Number.isNaN(c)))return e.cur.path=[...o,i,c],e.cur.pos=Math.min(e.cur.pos,r.s[c].length),n+2<e.cur.path.length&&(e.cur.pos=r.s[c].length),!0}return!1}function _ee(e){const t=xc(e.root,e.cur.path),n=t[e.cur.pos-1];if(n){if(yu(n)&&n.s.some(c=>c.length)){QR(e);return}t.splice(e.cur.pos-1,1),e.cur.pos--;return}if(!e.cur.path.length)return;const{path:o,index:i,slot:s}=N7(e),r=xc(e.root,o),a=r[i],l=a.s.slice(0,s).reduce((c,u)=>c+u.length,0);r.splice(i,1,...a.s.flat()),e.cur.path=o,e.cur.pos=i+l}const Qy=e=>e.root.length===0;function i5(e){e.cur={path:[],pos:e.root.length}}const WE={"−":"−",neg:"−","×":"×","÷":"÷",dms:"°",deg:"°",rad:"ʳ",gra:"ᵍ","⁻¹":"⁻¹",":":":",dot:"·","÷R":"÷R",nPr:"P",nCr:"C",and:" and ",or:" or ",xor:" xor ",xnor:" xnor ","→pol":"▸r∠θ","→rect":"▸a+bi","=":"=","≠":"≠","<":"<",">":">","≤":"≤","≥":"≥","∠":"∠","Ran#":"Ran#","%":"%","!":"!"};function Aee(e){return e in WE?WE[e]:/^h[A-F]$/.test(e)?e[1]:e.startsWith("e:")||e.startsWith("p:")||e.startsWith("s:")?e.slice(2):e}function ha(e){if(!e)return"";if(e.startsWith("@")){const k=e.slice(1);const c=(it().calc)||{};return c[k]||k}return e}const Nee=(e,t)=>e.length===t.length&&e.every((n,o)=>n===t[o]);function Pee(e,t){var n;if(e===".")return t.comma?",":".";if(e==="sep")return t.comma?".":",";if(e==="neg")return"−";if(e.startsWith("c:"))return((n=ZR[Number(e.slice(2))-1])==null?void 0:n.sym)??"?";if(e.startsWith("v:")){const o=JR[Number(e.slice(2))-1];return o?`${o.from}▸${o.to}`:"?"}return e==="→"?"→":Aee(e)}function eH({row:e,path:t,o:n}){const o=n.cursor&&Nee(n.cursor.path,t),i=[],s=r=>p.jsx("span",{className:"lcd-caret",ref:n.caret},`c${r}`);return!e.length&&t.length?n.linear?o&&s(0):p.jsx("span",{className:"lcd-box",children:o&&s(0)}):(e.forEach((r,a)=>{o&&n.cursor.pos===a&&i.push(s(a)),i.push(p.jsx(Lee,{it:r,path:[...t,a],o:n},a))}),o&&n.cursor.pos===e.length&&i.push(s(e.length)),i)}const VE=()=>p.jsx("svg",{className:"lcd-radical",viewBox:"0 0 10 20",preserveAspectRatio:"none","aria-hidden":"true",children:p.jsx("path",{d:"M0.5 12.5 L2.8 11 L5.6 20 L10 0"})});function Lee({it:e,path:t,o:n}){if(e.k==="t"){const i=e.t;if(i==="neg"||i==="−")return p.jsx("span",{className:`lcd-minus${i==="neg"?" neg":""}`,role:"img","aria-label":"−"});if(i==="+")return p.jsx("span",{className:"lcd-plus",role:"img","aria-label":"+"});if(i.startsWith("t:"))return p.jsx("span",{className:"lcd-txt",children:i.slice(2)});const s=i.endsWith("(")&&i.length>1;return p.jsx("span",{className:s||/^[a-zA-Z]{2,}/.test(i)?"lcd-fn":i.length===1&&/[a-zA-Z]/.test(i)?"lcd-var":void 0,children:Pee(i,n.setup)})}const o=i=>p.jsx(eH,{row:e.s[i],path:[...t,i],o:n});if(n.linear)switch(e.k){case"frac":return p.jsxs(p.Fragment,{children:[o(0),p.jsx("span",{children:"⌟"}),o(1)]});case"mixed":return p.jsxs(p.Fragment,{children:[o(0),p.jsx("span",{children:"⌟"}),o(1),p.jsx("span",{children:"⌟"}),o(2)]});case"sqrt":return p.jsxs(p.Fragment,{children:["√(",o(0),")"]});case"root":return p.jsxs(p.Fragment,{children:[o(0),p.jsx("span",{className:"lcd-fn",children:"x√"}),"(",o(1),")"]});case"pow":return p.jsxs(p.Fragment,{children:["^(",o(0),")"]});case"log":return p.jsxs(p.Fragment,{children:[p.jsx("span",{className:"lcd-fn",children:"log"}),"(",o(0),",",o(1),")"]});case"abs":return p.jsxs(p.Fragment,{children:[p.jsx("span",{className:"lcd-fn",children:"Abs"}),"(",o(0),")"]});case"int":return p.jsxs(p.Fragment,{children:["∫(",o(0),",",o(1),",",o(2),")"]});case"diff":return p.jsxs(p.Fragment,{children:[p.jsx("span",{className:"lcd-fn",children:"d/dx"}),"(",o(0),",",o(1),")"]});case"sum":return p.jsxs(p.Fragment,{children:["Σ(",o(0),",",o(1),",",o(2),")"]});case"prod":return p.jsxs(p.Fragment,{children:["Π(",o(0),",",o(1),",",o(2),")"]});case"rec":return p.jsxs(p.Fragment,{children:["‹",o(0),"›"]});case"e10":return p.jsxs(p.Fragment,{children:[p.jsx("span",{className:"lcd-e",children:"E"}),o(0)]})}switch(e.k){case"frac":return p.jsxs("span",{className:"lcd-frac",children:[p.jsx("span",{children:o(0)}),p.jsx("span",{children:o(1)})]});case"mixed":return p.jsxs("span",{className:"lcd-mixed",children:[o(0),p.jsxs("span",{className:"lcd-frac",children:[p.jsx("span",{children:o(1)}),p.jsx("span",{children:o(2)})]})]});case"sqrt":return p.jsxs("span",{className:"lcd-sqrt",children:[p.jsx(VE,{}),p.jsx("span",{className:"lcd-under",children:o(0)})]});case"root":return p.jsxs("span",{className:"lcd-sqrt",children:[p.jsx("sup",{className:"lcd-index",children:o(0)}),p.jsx(VE,{}),p.jsx("span",{className:"lcd-under",children:o(1)})]});case"pow":return p.jsx("sup",{className:"lcd-sup",children:o(0)});case"log":return p.jsxs("span",{children:[p.jsx("span",{className:"lcd-fn",children:"log"}),p.jsx("sub",{className:"lcd-sub",children:o(0)}),"(",o(1),")"]});case"abs":return p.jsx("span",{className:"lcd-abs",children:o(0)});case"int":case"sum":case"prod":return p.jsxs("span",{className:"lcd-big",children:[p.jsxs("span",{className:"lcd-op",children:[p.jsx("span",{className:"lcd-op-hi",children:o(2)}),p.jsx("span",{className:"lcd-op-sym",children:e.k==="int"?"∫":e.k==="sum"?"Σ":"Π"}),p.jsxs("span",{className:"lcd-op-lo",children:[e.k!=="int"&&p.jsx("span",{className:"lcd-var",children:"x="}),o(1)]})]}),e.k==="int"?p.jsxs(p.Fragment,{children:[o(0),p.jsx("span",{className:"lcd-var",children:"dx"})]}):p.jsxs(p.Fragment,{children:["(",o(0),")"]})]});case"diff":return p.jsxs("span",{className:"lcd-big",children:[p.jsxs("span",{className:"lcd-frac lcd-ddx",children:[p.jsx("span",{children:"d"}),p.jsx("span",{children:"dx"})]}),"(",o(0),")",p.jsxs("span",{className:"lcd-at",children:[p.jsx("span",{className:"lcd-var",children:"x="}),o(1)]})]});case"rec":return p.jsx("span",{className:"lcd-rec",children:o(0)});case"e10":return p.jsxs("span",{children:["×10",p.jsx("sup",{className:"lcd-sup",children:o(0)})]})}}function Fh({row:e,setup:t,cursor:n,caret:o}){const i=t.io==="LL"||t.io==="LD";return p.jsx("span",{className:"lcd-line",children:p.jsx(eH,{row:e,path:[],o:{cursor:n,setup:t,linear:i,caret:o??(()=>{})}})})}function tH({s:e}){return p.jsxs("div",{className:"lcd-status",children:[p.jsx("span",{className:e.shift?"on":"",children:"S"}),p.jsx("span",{className:e.alpha?"on":"",children:"A"}),p.jsx("span",{className:e.m?"on":"",children:"M"}),p.jsx("span",{className:e.sto?"on":"",children:"STO"}),p.jsx("span",{className:"on",children:e.angle}),e.fmt&&p.jsx("span",{className:"on",children:e.fmt}),e.mode&&p.jsx("span",{className:"on",children:e.mode}),e.insert&&p.jsx("span",{className:"on",children:"INS"}),p.jsxs("span",{className:"lcd-arrows",children:[p.jsx("span",{className:e.up?"on":"",children:"▲"}),p.jsx("span",{className:e.down?"on":"",children:"▼"})]})]})}function Eee({lines:e,setup:t}){return p.jsx("div",{className:"lcd-results",children:e.map((n,o)=>p.jsxs("div",{className:`lcd-result${n.right===!1?"":" right"}`,children:[n.label&&p.jsx("span",{className:"lcd-label",children:ha(n.label)}),p.jsx("span",{className:"lcd-value",children:p.jsx(Fh,{row:n.value,setup:t})})]},`${o}:${JSON.stringify(n.value)}`))})}function nH({view:e,setup:t,onTap:n}){const o=F.useRef(null),i=F.useRef(null);F.useLayoutEffect(()=>{var a,l;(a=o.current)==null||a.scrollIntoView({block:"nearest",inline:"nearest"}),(l=i.current)==null||l.scrollIntoView({block:"nearest",inline:"nearest"})});const s=a=>a?l=>i.current=l:void 0,r=it();switch(e.k){case"expr":return p.jsxs("div",{className:"lcd-expr",children:[e.head&&p.jsx("div",{className:"lcd-head",children:ha(e.head)}),p.jsx("div",{className:"lcd-input",children:p.jsx(Fh,{row:e.input,setup:t,cursor:e.cursor,caret:a=>o.current=a})}),e.error?p.jsxs("div",{className:"lcd-error",children:[p.jsx("b",{children:ha(`@err_${e.error}`)}),p.jsx("span",{children:(r.calc&&r.calc.errCancel)||"AC : Hủy"}),p.jsx("span",{children:(r.calc&&r.calc.errGoto)||"◀ ▶ : Sửa"})]}):e.lines&&p.jsx(Eee,{lines:e.lines,setup:t})]});case"menu":return p.jsxs("div",{className:`lcd-menu${e.icons?" icons":""}`,children:[e.title&&p.jsx("div",{className:"lcd-head",children:ha(e.title)}),p.jsx("div",{className:"lcd-menu-items",children:e.items.map((a,l)=>{var c;return p.jsxs("button",{className:l===e.sel?"sel":"",ref:s(l===e.sel),onPointerDown:u=>(u.preventDefault(),n(l)),children:[e.numbered&&p.jsxs("span",{className:"lcd-num",children:[((c=e.keys)==null?void 0:c[l])||(l<9?l+1:"ABCDEF"[l-9]),":"]}),ha(a)]},l)})})]});case"form":return p.jsxs("div",{className:"lcd-form",children:[e.title&&p.jsx("div",{className:"lcd-head",children:ha(e.title)}),e.rows.map((a,l)=>p.jsxs("div",{className:`lcd-form-row${l===e.sel?" sel":""}`,ref:s(l===e.sel),onPointerDown:c=>(c.preventDefault(),n(l)),children:[p.jsx("span",{className:"lcd-label",children:ha(a.label)}),p.jsx("span",{className:"lcd-value",children:l===e.sel&&e.edit?p.jsx(Fh,{row:e.edit.input,setup:t,cursor:e.edit.cursor,caret:c=>o.current=c}):p.jsx(Fh,{row:a.value,setup:t})})]},l))]});case"grid":return p.jsxs("div",{className:"lcd-grid-wrap",children:[e.title&&p.jsx("div",{className:"lcd-head",children:ha(e.title)}),p.jsx("div",{className:"lcd-grid-scroll",children:p.jsxs("table",{className:"lcd-grid",children:[p.jsx("thead",{children:p.jsxs("tr",{children:[e.numbered&&p.jsx("th",{}),e.cols.map((a,l)=>p.jsx("th",{children:ha(a)},l))]})}),p.jsx("tbody",{children:e.rows.map((a,l)=>p.jsxs("tr",{children:[e.numbered&&p.jsx("th",{children:l+1}),a.map((c,u)=>{const h=e.sel[0]===l&&e.sel[1]===u;return p.jsx("td",{className:h?"sel":"",ref:s(h),onPointerDown:d=>(d.preventDefault(),n(l*e.cols.length+u)),children:p.jsx(Fh,{row:c,setup:t})},u)})]},l))})]})}),p.jsx("div",{className:"lcd-grid-foot",children:e.edit?p.jsx(Fh,{row:e.edit.input,setup:t,cursor:e.edit.cursor,caret:a=>o.current=a}):e.foot&&p.jsx(Fh,{row:e.foot,setup:t})})]});case"list":return p.jsxs("div",{className:"lcd-list",children:[e.title&&p.jsx("div",{className:"lcd-head",children:ha(e.title)}),e.lines.map((a,l)=>p.jsxs("div",{className:`lcd-list-row${l===e.sel?" sel":""}`,ref:s(l===e.sel),onPointerDown:c=>(c.preventDefault(),n(l)),children:[p.jsx("span",{className:"lcd-label",children:ha(a.label)}),p.jsx("span",{className:"lcd-value",children:p.jsx(Fh,{row:a.value,setup:t})})]},l))]});case"message":return p.jsx("div",{className:"lcd-message",children:e.lines.map((a,l)=>p.jsx("div",{children:ha(a)},l))})}}const r0=(e,t)=>p.jsxs(p.Fragment,{children:[e,p.jsx("sup",{children:t})]}),a0=({sub:e})=>p.jsx("span",{className:`ck-box${e?" sub":""}`,"aria-hidden":"true"}),gM=e=>typeof e=="string"&&e.includes("▫")?e.split("▫").map((t,n)=>n?[p.jsx(a0,{},n),t]:t):e,yM=[[{k:"optn",main:"OPTN",cls:"fn"},{k:"calc",main:"CALC",shift:"SOLVE",alpha:"=",cls:"fn"},{k:"int",main:"∫▫",shift:"d/dx",alpha:":",cls:"fn"},{k:"x",main:p.jsx("i",{children:"x"}),name:"x",shift:"Σ▫",alpha:"Π▫",cls:"fn"}],[{k:"frac",main:"▫/▫",shift:"▫▫/▫",alpha:"÷R"},{k:"sqrt",main:"√▫",shift:"∛▫",alpha:"‹▫›"},{k:"sq",main:r0("x","2"),name:"x²",shift:"x³",base:"DEC"},{k:"pow",main:r0("x",p.jsx(a0,{})),name:"x^",shift:"ⁿ√▫",base:"HEX"},{k:"log",main:p.jsxs("span",{className:"ck-inline",children:["log",p.jsx(a0,{sub:!0}),p.jsx(a0,{})]}),name:"log",shift:r0("10",p.jsx(a0,{})),base:"BIN"},{k:"ln",main:"ln",shift:r0("e",p.jsx(a0,{})),base:"OCT"}],[{k:"neg",main:"(−)",shift:"log",alpha:"A"},{k:"dms",main:"° ′ ″",shift:"FACT",alpha:"B"},{k:"inv",main:r0("x","−1"),name:"x⁻¹",shift:"x!",alpha:"C"},{k:"sin",main:"sin",shift:"sin⁻¹",alpha:"D"},{k:"cos",main:"cos",shift:"cos⁻¹",alpha:"E"},{k:"tan",main:"tan",shift:"tan⁻¹",alpha:"F"}],[{k:"sto",main:"STO",shift:"RECALL"},{k:"eng",main:"ENG",shift:"← ∠",alpha:"i"},{k:"(",main:"(",shift:"Abs",alpha:"x"},{k:")",main:")",shift:",",alpha:"y"},{k:"sd",main:"S⇔D",shift:"ab/c⇔d/c",alpha:"z"},{k:"m+",main:"M+",shift:"M−",alpha:"M"}]],jee=[[{k:"7",main:"7",shift:"CONST"},{k:"8",main:"8",shift:"CONV"},{k:"9",main:"9",shift:"RESET"},{k:"del",main:"DEL",shift:"INS",alpha:"UNDO",cls:"del"},{k:"ac",main:"AC",shift:"OFF",cls:"del"}],[{k:"4",main:"4"},{k:"5",main:"5"},{k:"6",main:"6"},{k:"×",main:"×",shift:"nPr",alpha:"GCD"},{k:"÷",main:"÷",shift:"nCr",alpha:"LCM"}],[{k:"1",main:"1"},{k:"2",main:"2"},{k:"3",main:"3"},{k:"+",main:"+",shift:"Pol",alpha:"Int"},{k:"−",main:"−",shift:"Rec",alpha:"Intg"}],[{k:"0",main:"0",shift:"Rnd"},{k:".",main:".",shift:"Ran#",alpha:"RanInt"},{k:"exp",main:r0("×10","x"),name:"×10^x",shift:"π",alpha:"e"},{k:"ans",main:"Ans",shift:"%",alpha:"PreAns"},{k:"=",main:"=",shift:"≈"}]];function Eh({d:e,press:t,big:n}){const _ref=F.useRef(0);const _fire=o=>{const now=Date.now();if(now-_ref.current<200)return;_ref.current=now;if(o){try{o.preventDefault()}catch(e){}try{o.stopPropagation()}catch(e){}}t(e.k);};return p.jsxs("div",{className:"ck-cell",children:[p.jsxs("div",{className:"ck-labels",children:[p.jsx("span",{className:"ck-shift",children:gM(e.shift??"")}),e.base?p.jsx("span",{className:"ck-base",children:e.base}):p.jsx("span",{className:"ck-alpha",children:gM(e.alpha??"")})]}),p.jsx("button",{type:"button",className:`ck${n?" big":""}${e.cls?` ${e.cls}`:""}`,"aria-label":e.name??(typeof e.main=="string"?e.main:e.k),onPointerDown:_fire,children:gM(e.main)})]})}const e2=()=>{const e=document.querySelector(".app");return e&&parseFloat(getComputedStyle(e).paddingTop)||0},$ee={Enter:"=","=":"=",Backspace:"del",Escape:"ac",Delete:"ac",ArrowLeft:"left",ArrowRight:"right",ArrowUp:"up",ArrowDown:"down","+":"+","-":"−","*":"×","/":"÷","^":"pow","(":"(",")":")",".":".",",":".",x:"x","!":["shift","inv"],s:"sin",c:"cos",t:"tan",l:"ln",r:"sqrt",p:["shift","exp"]},D2=new Set,PS=()=>D2.forEach(e=>e());function Dee({machine:e,place:t,onPlace:n,scale:o,onScale:i,screen:s,onScreen:r,onClose:a}){if(!e){if(typeof window!=="undefined"&&window.CasioCalc&&window.CasioCalc.Machine){window.__casioSharedMachine=window.__casioSharedMachine||new window.CasioCalc.Machine();e=window.__casioSharedMachine;}else return null;}const[,l]=F.useState(0),c=F.useRef(null),_arrowRef=F.useRef(0),[u,h]=F.useState(t),[d,f]=F.useState(o),g=it(),[calcModel,setCalcModel]=F.useState(()=>{try{const m0=localStorage.getItem("minnote_calc_model")||"casio";window.__minnoteCalcModel=m0;return m0}catch(_){window.__minnoteCalcModel="casio";return"casio"}}),[isFlat,setIsFlat]=F.useState(false),v=A=>{if(A==="left"||A==="right"){const D=[...document.querySelectorAll(".lcd-result")].filter(K=>K.scrollWidth>K.clientWidth+1),q=A==="left"?-1:1,W=K=>q<0?K.scrollLeft>0:K.scrollLeft+K.clientWidth<K.scrollWidth-1;if(D.some(W)){for(const K of D)K.scrollLeft+=q*K.clientWidth*.6;return}}if(e.press(A),PS(),e.off){e.off=!1,a();return}l(D=>D+1)},b=A=>{e.tap(A),PS(),l(D=>D+1)},_onArrow=K=>A=>{const now=Date.now();if(now-_arrowRef.current<250)return;_arrowRef.current=now;if(A){try{A.preventDefault()}catch(e){}try{A.stopPropagation()}catch(e){}}v(K);};F.useEffect(()=>{const A=()=>l(D=>D+1);return D2.add(A),()=>void D2.delete(A)},[]),F.useEffect(()=>{const A=()=>{const D=c.current;if(!D||window.innerWidth<=560)return;const q=D.getBoundingClientRect(),W=u??{x:q.left,y:q.top},K=Math.max(0,Math.min(W.x,window.innerWidth-q.width)),$=Math.max(e2(),Math.min(W.y,window.innerHeight-q.height-8));(u?K!==u.x||$!==u.y:$!==q.top||K!==q.left)&&h({x:K,y:$});const O=Math.max(Zy.min,d*(window.innerHeight-8-$)/q.height);O<d-.001&&f(O)};return A(),window.addEventListener("resize",A),()=>window.removeEventListener("resize",A)},[u,d]);const k=F.useRef(null),w=A=>{const D=k.current,q=D.top?D.y-A.clientY:A.clientY-D.y,W=Math.max((D.w+A.clientX-D.x)/D.w,(D.h+q)/D.h),K=D.top?D.bottom-Math.max(8,e2()):window.innerHeight-8-(D.bottom-D.h),$=Math.min((window.innerWidth-D.left)/(D.w/D.scale),K/(D.h/D.scale));return Math.max(Zy.min,Math.min(Zy.max,$,D.scale*W))},x=A=>{const D=k.current;return{x:D.left,y:D.top?D.bottom-D.h/D.scale*A:D.bottom-D.h}},S=(A,D)=>{A.preventDefault(),A.stopPropagation();const q=c.current.getBoundingClientRect();u||h({x:q.left,y:q.top}),k.current={x:A.clientX,y:A.clientY,w:q.width,h:q.height,scale:d,id:A.pointerId,top:D,left:q.left,bottom:q.bottom},A.currentTarget.setPointerCapture(A.pointerId)},_=A=>{var q;if(((q=k.current)==null?void 0:q.id)!==A.pointerId)return;const D=w(A);f(D),k.current.top&&h(x(D))},T=A=>{var K;if(((K=k.current)==null?void 0:K.id)!==A.pointerId)return;const D=w(A),q=k.current.top?x(D):null;k.current=null,f(D),i(D),q&&h(q);const W=c.current.getBoundingClientRect();n(q??u??{x:W.left,y:W.top})};F.useEffect(()=>{var A;(A=c.current)==null||A.focus({preventScroll:!0});if(!u&&c.current){const q=c.current.getBoundingClientRect();const initX=Math.max(16,window.innerWidth-q.width-20);const initY=48;h({x:initX,y:initY});if(typeof n==="function")n({x:initX,y:initY})}},[]);const C=F.useRef(null),P={...u?{left:u.x,top:u.y,right:"auto",bottom:"auto"}:{},...d!==1?{transform:`scale(${d})`,transformOrigin:"0 0"}:{}},j=e.view(),L=e.status();return p.jsxs("div",{className:`calc${d!==1?" scaled":""}${isFlat?" calc-flat":""}${calcModel==="vinacal"?" calc-vinacal-model":""}`,ref:c,tabIndex:-1,style:P,onPointerDown:()=>{var A;return(A=c.current)==null?void 0:A.focus({preventScroll:!0})},onKeyDown:A=>{if(A.ctrlKey||A.metaKey||A.altKey)return;const D=/^[0-9]$/.test(A.key)?A.key:$ee[A.key];if(D){A.preventDefault(),A.stopPropagation();for(const q of Array.isArray(D)?D:[D])v(q)}},children:[p.jsxs("div",{className:"calc-title",style:{cursor:"move",userSelect:"none",touchAction:"none"},onPointerDown:A=>{if(A.target.closest("button"))return;const D=c.current?c.current.getBoundingClientRect():{left:0,top:0};C.current={dx:A.clientX-D.left,dy:A.clientY-D.top,id:A.pointerId,curX:D.left,curY:D.top};try{A.currentTarget.setPointerCapture(A.pointerId)}catch(e){}},onPointerMove:A=>{const D=C.current;if(!D||D.id!==A.pointerId)return;const q=c.current;const newX=Math.max(0,Math.min(A.clientX-D.dx,window.innerWidth-(q?q.offsetWidth:320)));const newY=Math.max(e2(),Math.min(A.clientY-D.dy,window.innerHeight-40));D.curX=newX;D.curY=newY;if(q){q.style.left=newX+"px";q.style.top=newY+"px";q.style.right="auto";q.style.bottom="auto";}h({x:newX,y:newY})},onPointerUp:A=>{if(C.current){try{A.currentTarget.releasePointerCapture(A.pointerId)}catch(e){}const finalPos={x:C.current.curX,y:C.current.curY};h(finalPos);if(typeof n==="function")n(finalPos);C.current=null}},onPointerCancel:A=>{if(C.current){try{A.currentTarget.releasePointerCapture(A.pointerId)}catch(e){}C.current=null}},children:[p.jsx("span",{className:"calc-name",style:{cursor:"move",fontWeight:700,letterSpacing:"0.5px"},children:calcModel==="vinacal"?"VINACAL 680EX PLUS III":(isFlat?"MÁY TÍNH KHOA HỌC":"CASIO fx-580VN X")}),p.jsx("button",{type:"button",className:"calc-close calc-switch-btn","aria-label":"Chuyển đổi máy tính",title:calcModel==="casio"?"Chuyển sang Vinacal 680EX":"Chuyển sang Casio fx-580VN X",onPointerDown:A=>A.stopPropagation(),onClick:()=>{setCalcModel(V=>{const next=V==="casio"?"vinacal":"casio";window.__minnoteCalcModel=next;try{localStorage.setItem("minnote_calc_model",next)}catch(_){}setTimeout(()=>PS(),30);return next})},children:p.jsxs("svg",{viewBox:"0 0 24 24",children:[p.jsx("path",{d:"M20 17H4M4 17l4-4M4 17l4 4M4 7h16M20 7l-4-4M20 7l-4 4"})]})}),p.jsx("button",{type:"button",className:"calc-close calc-camera-btn","aria-label":"Chụp màn hình máy tính vào bảng",title:"Chụp màn hình máy tính vào bảng",onPointerDown:A=>A.stopPropagation(),onClick:()=>window.__minnoteCaptureLcdToBoard&&window.__minnoteCaptureLcdToBoard(calcModel),children:p.jsxs("svg",{viewBox:"0 0 24 24",children:[p.jsx("path",{d:"M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"}),p.jsx("circle",{cx:"12",cy:"13",r:"4"})]})}),p.jsx("button",{type:"button",className:`calc-close calc-screen-btn${s?" on":""}`,"aria-label":g.calcScreen||"Màn hình LCD phóng to",title:g.calcScreen||"Màn hình LCD phóng to","aria-pressed":s,onPointerDown:A=>A.stopPropagation(),onClick:r,children:p.jsxs("svg",{viewBox:"0 0 16 14","aria-hidden":"true",children:[p.jsx("rect",{x:"1",y:"1",width:"14",height:"9",rx:"1.5"}),p.jsx("path",{d:"M5 13h6M8 10v3"})]})}),p.jsx("button",{type:"button",className:"calc-close","aria-label":g.close||"Đóng",onPointerDown:A=>A.stopPropagation(),onClick:a,children:"✕"})]}),...(calcModel==="vinacal"?[p.jsx("iframe",{key:"vinacal",className:"calc-vinacal-iframe",src:"./assets/vinacal/index.html",title:"VINACAL 680EX PLUS III"})]:[p.jsxs("div",{key:"lcd",className:"calc-lcd",children:[p.jsx(tH,{s:L}),p.jsx("div",{className:"lcd-main",children:p.jsx(nH,{view:j,setup:e.setup,onTap:b})})]}),isFlat?renderFlatKeypad(p,v):p.jsxs("div",{key:"keys",className:"calc-keys",children:[p.jsxs("div",{className:"ck-top",children:[p.jsxs("div",{className:"ck-row ck-head",children:[p.jsx(Eh,{d:{k:"shift",main:"SHIFT",cls:"round shift"},press:v}),p.jsx(Eh,{d:{k:"alpha",main:"ALPHA",cls:"round alpha"},press:v}),p.jsxs("div",{className:"ck-pad",children:[p.jsx("button",{type:"button",className:"ck-arrow up","aria-label":"↑",onPointerDown:_onArrow("up"),children:"▲"}),p.jsx("button",{type:"button",className:"ck-arrow left","aria-label":"←",onPointerDown:_onArrow("left"),children:"◀"}),p.jsx("button",{type:"button",className:"ck-arrow right","aria-label":"→",onPointerDown:_onArrow("right"),children:"▶"}),p.jsx("button",{type:"button",className:"ck-arrow down","aria-label":"↓",onPointerDown:_onArrow("down"),children:"▼"})]}),p.jsx(Eh,{d:{k:"menu",main:"MENU",shift:"SETUP",cls:"round"},press:v}),p.jsx(Eh,{d:{k:"on",main:"ON",cls:"round"},press:v})]}),p.jsxs("div",{className:"ck-row ck-second",children:[yM[0].slice(0,2).map(A=>p.jsx(Eh,{d:A,press:v},A.k)),p.jsx("div",{className:"ck-gap"}),yM[0].slice(2).map(A=>p.jsx(Eh,{d:A,press:v},A.k))]}),yM.slice(1).map((A,D)=>p.jsx("div",{className:"ck-row",children:A.map(q=>p.jsx(Eh,{d:q,press:v},q.k))},D))]}),p.jsx("div",{className:"ck-bottom",children:jee.map((A,D)=>p.jsx("div",{className:"ck-row",children:A.map(q=>p.jsx(Eh,{d:q,press:v,big:!0},q.k))},D))})]})]),[!1,!0].map(A=>p.jsx("div",{className:`calc-resize${A?" top":""}`,role:"separator","aria-label":g.calcResize,onPointerDown:D=>S(D,A),onPointerMove:_,onPointerUp:T,children:p.jsx("svg",{viewBox:"0 0 12 12","aria-hidden":"true",children:p.jsx("path",{d:A?"M11 9 3 1M11 5 7 1":"M11 3 3 11M11 7 7 11"})})},String(A)))]})}function Bee({machine:e,place:t,scale:n,onPlace:o,onScale:i,onClose:s}){if(!e){if(typeof window!=="undefined"&&window.CasioCalc&&window.CasioCalc.Machine){window.__casioSharedMachine=window.__casioSharedMachine||new window.CasioCalc.Machine();e=window.__casioSharedMachine;}else return null;}const Jy={min:0.5,max:2.0};const[,r]=F.useState(0),mirRef=F.useRef(null);F.useEffect(()=>{const x=()=>r(S=>S+1);return D2.add(x),()=>void D2.delete(x)},[]);const activeM=window.__minnoteCalcModel||(document.querySelector(".calc-vinacal-iframe")?"vinacal":"casio");F.useEffect(()=>{if(activeM!=="vinacal")return;let dead=!1,obs=null,raf=0,t0=null;const draw=()=>{if(dead||!mirRef.current)return;const ifr=document.querySelector(".calc-vinacal-iframe");const lcd=ifr&&ifr.contentWindow&&ifr.contentWindow.document&&ifr.contentWindow.document.getElementById("lcd");if(lcd&&window.__minnoteRenderLcdElement){window.__minnoteRenderLcdElement(lcd,{scale:2,bezel:!1,canvas:mirRef.current}).catch(()=>{})}};const sched=()=>{if(dead)return;cancelAnimationFrame(raf);raf=requestAnimationFrame(draw)};const attach=()=>{if(dead)return;const ifr=document.querySelector(".calc-vinacal-iframe");const lcd=ifr&&ifr.contentWindow&&ifr.contentWindow.document&&ifr.contentWindow.document.getElementById("lcd");if(!lcd){t0=setTimeout(attach,180);return}draw();obs&&obs.disconnect();obs=new MutationObserver(sched);obs.observe(lcd,{childList:!0,subtree:!0,attributes:!0,characterData:!0});ifr.addEventListener("load",sched)};attach();return()=>{dead=!0;cancelAnimationFrame(raf);clearTimeout(t0);obs&&obs.disconnect()}},[activeM]);const a=it(),l=F.useRef(null),[c,u]=F.useState(t),[h,d]=F.useState(n),f=(x,S)=>{const _=l.current;return Math.min((window.innerWidth-8-x)/_.offsetWidth,(window.innerHeight-8-S)/_.offsetHeight)};F.useEffect(()=>{const x=()=>{const S=l.current;if(!S||!window.innerWidth||!window.innerHeight)return;const _=S.getBoundingClientRect(),T=Math.max(0,Math.min(_.left,window.innerWidth-_.width)),C=Math.max(e2(),Math.min(_.top,window.innerHeight-_.height));(T!==_.left||C!==_.top)&&u({x:T,y:C});const P=Math.max(Jy.min,Math.min(h,f(T,C)));P<h-1e-6&&d(P)};return x(),window.addEventListener("resize",x),()=>window.removeEventListener("resize",x)},[c,h]);const g=F.useRef(null),v=F.useRef(null),b=x=>{const S=v.current,_=Math.max((S.w*S.scale+x.clientX-S.x)/S.w,(S.h*S.scale+x.clientY-S.y)/S.h);return Math.max(Jy.min,Math.min(Jy.max,f(S.left,S.top),_))},k={...c?{left:c.x,top:c.y}:{},transform:`scale(${h})`,transformOrigin:"0 0"},w=x=>{e.tap(x),PS()};return p.jsxs("div",{className:"calc-screen",ref:l,style:k,children:[p.jsxs("div",{className:"calc-title",onPointerDown:x=>{if(x.target.closest("button"))return;const S=l.current.getBoundingClientRect();g.current={dx:x.clientX-S.left,dy:x.clientY-S.top,id:x.pointerId},x.currentTarget.setPointerCapture(x.pointerId)},onPointerMove:x=>{const S=g.current;if(!S||S.id!==x.pointerId)return;const _=l.current.getBoundingClientRect();u({x:Math.max(0,Math.min(x.clientX-S.dx,window.innerWidth-_.width)),y:Math.max(e2(),Math.min(x.clientY-S.dy,window.innerHeight-40))})},onPointerUp:()=>{g.current&&c&&o(c),g.current=null},children:[p.jsx("span",{className:"calc-name",children:a.calcScreen}),p.jsx("button",{type:"button",className:"calc-close calc-camera-btn","aria-label":"Chụp màn hình máy tính vào bảng",title:"Chụp màn hình máy tính vào bảng",onPointerDown:x=>x.stopPropagation(),onClick:()=>window.__minnoteCaptureLcdToBoard&&window.__minnoteCaptureLcdToBoard(activeM==="vinacal"?"vinacal":"screen"),children:p.jsxs("svg",{viewBox:"0 0 24 24",children:[p.jsx("path",{d:"M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"}),p.jsx("circle",{cx:"12",cy:"13",r:"4"})]})}),p.jsx("button",{className:"calc-close","aria-label":a.close,onPointerDown:x=>x.stopPropagation(),onClick:s,children:"✕"})]}),activeM==="vinacal"?p.jsx("canvas",{ref:mirRef,className:"calc-lcd-mirror",width:576,height:236}):p.jsxs("div",{className:"calc-lcd",children:[p.jsx(tH,{s:e.status()}),p.jsx("div",{className:"lcd-main",children:p.jsx(nH,{view:e.view(),setup:e.setup,onTap:w})})]}),p.jsx("div",{className:"calc-resize",role:"separator","aria-label":a.calcScreenResize,onPointerDown:x=>{x.preventDefault(),x.stopPropagation();const S=l.current.getBoundingClientRect();c||u({x:S.left,y:S.top}),v.current={x:x.clientX,y:x.clientY,scale:h,w:l.current.offsetWidth,h:l.current.offsetHeight,left:S.left,top:S.top,id:x.pointerId},x.currentTarget.setPointerCapture(x.pointerId)},onPointerMove:x=>{var S;((S=v.current)==null?void 0:S.id)===x.pointerId&&d(b(x))},onPointerUp:x=>{const S=v.current;if((S==null?void 0:S.id)!==x.pointerId)return;const _=b(x);v.current=null,d(_),i(_),o(c??{x:S.left,y:S.top})},children:p.jsx("svg",{viewBox:"0 0 12 12","aria-hidden":"true",children:p.jsx("path",{d:"M11 3 3 11M11 7 7 11"})})})]})}class hr extends Error{constructor(n){super(n);xe(this,"code");this.code=n}}const He=e=>{throw new hr(e)},GE=10n**30n,Oee=8,km=e=>e<0n?-e:e;function eb(e,t){for(e=km(e),t=km(t);t;)[e,t]=[t,e%t];return e}function Mc(e,t=1n){t===0n&&He("math"),t<0n&&(e=-e,t=-t);const n=eb(e,t)||1n;return{n:e/n,d:t/n}}const Iee=(e,t)=>Mc(e.n*t.d+t.n*e.d,e.d*t.d),LS=(e,t)=>Mc(e.n*t.n,e.d*t.d),Fee=e=>km(e.n)>GE||e.d>GE,oH=e=>Number(e.n)/Number(e.d),Ree=e=>oH(e.q)*(e.r===1n?1:Math.sqrt(Number(e.r)))*(e.pi?Math.PI:1);function ES(e){const t=[];for(const o of e){const i=t.find(s=>s.r===o.r&&s.pi===o.pi);i?i.q=Iee(i.q,o.q):t.push({...o})}const n=t.filter(o=>o.q.n!==0n);if(!(n.length>Oee||n.some(o=>Fee(o.q))))return n.sort((o,i)=>o.pi-i.pi||(o.r===1n?-1:i.r===1n?1:o.r>i.r?-1:o.r<i.r?1:0))}function xg(e,t){const n=e&&ES(e);return n?{v:n.reduce((o,i)=>o+Ree(i),0),x:n}:Rt(t)}function Rt(e){return Number.isNaN(e)&&He("math"),(!Number.isFinite(e)||Math.abs(e)>=1e100)&&He("math"),{v:Math.abs(e)<1e-99?0:e}}const _t=(e,t=1)=>{const n=Mc(BigInt(e),BigInt(t));return xg([{q:n,r:1n,pi:0}],oH(n))},hn={v:0,x:[]},Ui=_t(1),P7={v:Math.PI,x:[{q:Mc(1n),r:1n,pi:1}]},t2=e=>!!e.x;function ms(e){if(e.x)return e.x.length?e.x.length===1&&e.x[0].r===1n&&!e.x[0].pi?e.x[0].q:void 0:Mc(0n)}const On=e=>e.x?e.x.length===0:e.v===0,ka=e=>{const t=ms(e);return t?t.d===1n:Number.isInteger(e.v)};function ju(e){const t=ms(e);return t?t.d===1n&&km(t.n)<2n**53n?Number(t.n):void 0:Number.isInteger(e.v)?e.v:Math.abs(e.v-Math.round(e.v))<1e-10*Math.max(1,Math.abs(e.v))?Math.round(e.v):void 0}function L7(e){const t=/^(\d*)(?:\.(\d*))?(?:E([+-]?\d+))?$/.exec(e);(!t||t[1]===""&&!t[2])&&He("syntax");const n=t[2]??"";let o=BigInt((t[1]||"0")+n),i=10n**BigInt(n.length);const s=Number(t[3]??0);if(Math.abs(s)>400)return Rt(Number(e));s>0?o*=10n**BigInt(s):s<0&&(i*=10n**BigInt(-s));const r=Mc(o,i);return xg([{q:r,r:1n,pi:0}],Number(e))}const Ho=e=>e.x?{v:-e.v,x:e.x.map(t=>({...t,q:{n:-t.q.n,d:t.q.d}}))}:Rt(-e.v),Un=(e,t)=>e.x&&t.x?xg([...e.x,...t.x],e.v+t.v):Rt(e.v+t.v),si=(e,t)=>Un(e,Ho(t));function jS(e,t){const n=[];for(const o of e)for(const i of t){if(o.pi+i.pi>1)return;const s=eb(o.r,i.r);n.push({q:LS(LS(o.q,i.q),Mc(s)),r:o.r/s*(i.r/s),pi:o.pi+i.pi})}return n}const Nt=(e,t)=>e.x&&t.x?xg(jS(e.x,t.x),e.v*t.v):Rt(e.v*t.v);function Hee(e){for(let t=2n;t*t<=e;t++)if(e%t===0n)return t;return e}function ln(e,t){if(On(t)&&He("math"),!e.x||!t.x)return Rt(e.v/t.v);let n=e.x,o=t.x;if(o.every(s=>s.pi)){if(!n.every(s=>s.pi))return Rt(e.v/t.v);n=n.map(s=>({...s,pi:0})),o=o.map(s=>({...s,pi:0}))}else if(o.some(s=>s.pi))return Rt(e.v/t.v);for(let s=0;o.length>1||o.length===1&&o[0].r!==1n;s++){if(s>12)return Rt(e.v/t.v);const r=Hee(o.find(u=>u.r!==1n).r),a=o.map(u=>u.r%r===0n?{...u,q:{n:-u.q.n,d:u.q.d}}:u),l=ES(jS(n,a)??[]),c=ES(jS(o,a)??[]);if(!l||!c||!c.length)return Rt(e.v/t.v);n=l,o=c}const i=Mc(o[0].q.d,o[0].q.n);return xg(n.map(s=>({...s,q:LS(s.q,i)})),e.v/t.v)}const zee=e=>On(e)?0:e.v>0?1:-1,uw=e=>zee(e)<0?Ho(e):e;function _u(e,t){return e.x&&t.x?On(si(e,t)):Math.abs(e.v-t.v)<=1e-13*Math.max(1,Math.abs(e.v),Math.abs(t.v))}const qee=(e,t)=>_u(e,t)?0:e.v<t.v?-1:1;function Kee(e){if(e>10n**13n)return;let t=Number(e),n=1,o=1;for(let i=2;i*i<=t;i++){for(;t%(i*i)===0;)t/=i*i,n*=i;t%i===0&&(t/=i,o*=i)}return[BigInt(n),BigInt(o*t)]}function UE(e,t){if(e<0n)return;if(e<2n)return e;const n=BigInt(Math.round(Math.pow(Number(e),1/t)));for(const o of[n-1n,n,n+1n])if(o>=0n&&o**BigInt(t)===e)return o}function lr(e){e.v<0&&!On(e)&&He("math");const t=ms(e);if(t){const n=Kee(t.n*t.d);if(n)return xg([{q:Mc(n[0],t.d),r:n[1],pi:0}],Math.sqrt(e.v))}return Rt(Math.sqrt(Math.max(0,e.v)))}function $S(e,t){if(t===2)return lr(e);const n=e.v<0;n&&t%2===0&&He("math");const o=ms(e);if(o&&t>0){const s=UE(km(o.n),t),r=UE(o.d,t);if(s!==void 0&&r!==void 0)return _t(n?-s:s,r)}const i=Math.pow(Math.abs(e.v),1/t);return Rt(n?-i:i)}function Mg(e,t){const n=ms(t);if(n&&n.d===1n&&km(n.n)<=256n&&e.x){let o=km(n.n),i=e,s=Ui;for(;o>0n;)o&1n&&(s=Nt(s,i)),o>>=1n,o&&(i=Nt(i,i));return n.n<0n?ln(Ui,s):s}if(n&&n.d<=12n&&ms(e)){const o=Number(n.d);e.v<0&&o%2===0&&He("math");const i=$S(e,o);if(i.x||o===2)return Mg(i,_t(n.n))}if(e.v===0)return t.v<=0&&He("math"),hn;if(e.v<0){if(n&&n.d%2n===1n){const o=Math.pow(-e.v,t.v);return Rt(n.n%2n===0n?o:-o)}if(Number.isInteger(t.v))return Rt(Math.pow(e.v,t.v));He("math")}return Rt(Math.pow(e.v,t.v))}function hl(e){if(e.x)return e;const t=e.v;if(t===0)return hn;if(Math.abs(t)>=1e15||Math.abs(t)<1e-10)return e;if(Number.isInteger(t))return _t(BigInt(t));let n=Math.abs(t),[o,i,s,r]=[0,1,1,0];for(let a=0;a<40;a++){const l=Math.floor(n);if([o,i,s,r]=[s,r,l*s+o,l*r+i],String(s).length+String(r).length>10)break;if(Math.abs(Math.abs(t)-s/r)<=5e-14*Math.max(1,Math.abs(t)))return _t(t<0?-s:s,r);const c=n-l;if(c<1e-15)break;n=1/c}return e}function E7(e){const t=ms(e);if(t)return t.d===1n?t.n:void 0;const n=ju(e);return n===void 0?void 0:BigInt(n)}const Wee=[.9914553711208126,.9491079123427585,.8648644233597691,.7415311855993945,.5860872354676911,.4058451513773972,.20778495500789848,0],XE=[.022935322010529224,.06309209262997856,.10479001032225019,.14065325971552592,.1690047266392679,.19035057806478542,.20443294007529889,.20948214108472782],YE=[.1294849661688697,.27970539148927664,.3818300505051189,.4179591836734694];function Vee(e,t,n){const o=(t+n)/2,i=(n-t)/2,s=e(o);let r=s*XE[7],a=s*YE[3];for(let l=0;l<7;l++){const c=i*Wee[l],u=e(o-c)+e(o+c);r+=XE[l]*u,l%2===1&&(a+=YE[(l-1)/2]*u)}return[r*i,Math.abs((r-a)*i)]}function Gee(e,t,n,o){if(t===n)return 0;(!Number.isFinite(t)||!Number.isFinite(n))&&He("math");const i=[],s=(r,a)=>{const[l,c]=Vee(e,r,a);i.push([r,a,l,c])};s(t,n);for(let r=0;r<2e3;r++){let a=0,l=0,c=0;if(i.forEach((f,g)=>{a+=f[2],l+=f[3],f[3]>i[c][3]&&(c=g)}),Number.isFinite(a)||He("math"),l<=Math.max(1e-14,1e-12*Math.abs(a)))return a;Date.now()>o&&He("timeout");const[u,h]=i[c];i.splice(c,1);const d=(u+h)/2;s(u,d),s(d,h)}return i.reduce((r,a)=>r+a[2],0)}function Uee(e,t){let n=Math.max(.001,Math.abs(t)*.001);const o=[];let i=0;for(let a=0;a<6;a++,n/=2){const[l,c]=[e(t+n),e(t-n)];i=Math.max(i,Math.abs(l),Math.abs(c));const u=[(l-c)/(2*n)];for(let h=1;h<=a;h++)u.push(u[h-1]+(u[h-1]-o[a-1][h-1])/(4**h-1));o.push(u)}const s=o[5][5];Number.isFinite(s)||He("math");const r=o[4][4];return Math.abs(s-r)>1e-5*Math.max(1,Math.abs(s))&&He("math"),Math.abs(s)<=30*Number.EPSILON*i/(n*2)?0:s}function Xee(e,t,n){const o=f=>{try{const g=e(f);return Number.isFinite(g)?g:NaN}catch{return NaN}};let i=t,s=o(i);for(let f=1e-7*(Math.abs(t)+1);Number.isNaN(s)&&f<1e10*(Math.abs(t)+1);f*=2){Date.now()>n&&He("timeout");for(const g of[t-f,t+f]){const v=o(g);if(!Number.isNaN(v)){i=g,s=v;break}}}Number.isNaN(s)&&He("cantSolve");const r=i;if(s===0)return i;let a=NaN,l=NaN;for(let f=0;f<200&&(Date.now()>n&&He("timeout"),!Number.isNaN(s));f++){const g=Math.max(1e-8,Math.abs(i)*1e-8),v=(o(i+g)-o(i-g))/(2*g);let b=Number.isFinite(v)&&v!==0?s/v:NaN;Number.isFinite(b)||(b=-(Math.abs(i)+1)*.1);const k=1e3*(Math.abs(i)+1);Math.abs(b)>k&&(b=Math.sign(b)*k);let w=i-b,x=o(w);for(let S=0;S<30&&(Number.isNaN(x)||Math.abs(x)>Math.abs(s));S++)b/=2,w=i-b,x=o(w);if(Number.isNaN(x))break;if(Math.sign(x)!==Math.sign(s)){a=i,l=w;break}if(x===0||Math.abs(w-i)<=1e-15*Math.max(1,Math.abs(i))){if(Math.abs(x)<1e-9*Math.max(1,Math.abs(w)))return w;break}i=w,s=x}if(Number.isNaN(a)){const f=o(r);for(let g=.001;g<1e12&&Number.isNaN(a);g*=1.6){Date.now()>n&&He("timeout");for(const v of[r+g*(Math.abs(r)+1),r-g*(Math.abs(r)+1)]){const b=o(v);if(!Number.isNaN(b)&&!Number.isNaN(f)&&(b===0||Math.sign(b)!==Math.sign(f))){if(b===0)return v;a=r,l=v;break}}}Number.isNaN(a)&&He("cantSolve")}let c=Math.min(a,l),u=Math.max(a,l),h=o(c),d=o(u);for(let f=0;f<400&&!(Math.abs(u-c)<=1e-15*Math.max(1,Math.abs(c)));f++){let g=u-d*(u-c)/(d-h);g>c&&g<u||(g=(c+u)/2);const v=o(g);if(Number.isNaN(v)&&He("cantSolve"),v===0)return g;Math.sign(v)===Math.sign(h)?(c=g,h=v,d/=2):(u=g,d=v,h/=2)}return(c+u)/2}function Yee(e){const t=e.length-1,n=e.map(a=>a/e[0]),o=a=>{let l=[1,0],c=[0,0];for(let u=1;u<=t;u++)c=[c[0]*a[0]-c[1]*a[1]+l[0],c[0]*a[1]+c[1]*a[0]+l[1]],l=[l[0]*a[0]-l[1]*a[1]+n[u],l[0]*a[1]+l[1]*a[0]];return[l,c]},i=(a,l)=>{const c=l[0]*l[0]+l[1]*l[1];return[(a[0]*l[0]+a[1]*l[1])/c,(a[1]*l[0]-a[0]*l[1])/c]},s=1+Math.max(...n.slice(1).map(Math.abs));let r=Array.from({length:t},(a,l)=>[s*.6*Math.cos(2*Math.PI*l/t+.4),s*.6*Math.sin(2*Math.PI*l/t+.4)]);for(let a=0;a<500;a++){let l=0;if(r=r.map((c,u)=>{const[h,d]=o(c);if(h[0]===0&&h[1]===0)return c;const f=i(h,d);let g=[0,0];r.forEach((b,k)=>{if(k===u)return;const w=i([1,0],[c[0]-b[0],c[1]-b[1]]);g=[g[0]+w[0],g[1]+w[1]]});const v=i(f,[1-(f[0]*g[0]-f[1]*g[1]),-(f[0]*g[1]+f[1]*g[0])]);return l=Math.max(l,Math.hypot(v[0],v[1])/(1+Math.hypot(c[0],c[1]))),[c[0]-v[0],c[1]-v[1]]}),l<1e-16)break}return r}let qf;function wd(e){if(!qf){const t=lr(_t(2)),n=lr(_t(3)),o=lr(_t(6));qf=[_t(1),ln(Un(o,t),_t(4)),ln(n,_t(2)),ln(t,_t(2)),_t(1,2),ln(Un(o,Ho(t)),_t(4)),_t(0)]}return e=(e%24+24)%24,e<=6?qf[e]:e<=12?Ho(qf[12-e]):e<=18?Ho(qf[e-12]):qf[24-e]}function j7(e,t){if(!t2(e))return;let n;if(t==="deg")n=ln(e,_t(15));else if(t==="gra")n=ln(e,_t(50,3));else{if(e.x.length===0)return 0;if(e.x.length!==1||e.x[0].pi!==1||e.x[0].r!==1n)return;n=Nt(_t(e.x[0].q.n,e.x[0].q.d),_t(12))}const o=ms(n);if(!(!o||o.d!==1n))return Number(o.n%24n)}function B2(e,t){return t==="deg"?e*Math.PI/180:t==="gra"?e*Math.PI/200:e}function iH(e,t){return t==="deg"?e*180/Math.PI:t==="gra"?e*200/Math.PI:e}function V4(e,t){return t==="deg"?_t(15*e):t==="gra"?_t(50*e,3):Nt(_t(e,12),P7)}function $7(e,t){Math.abs(B2(e.v,t))>1e10*Math.PI/180*1.5&&He("math")}function DS(e,t){const n=j7(e,t);return n!==void 0?wd(6-n):($7(e,t),Rt(Math.sin(B2(e.v,t))))}function BS(e,t){const n=j7(e,t);return n!==void 0?wd(n):($7(e,t),Rt(Math.cos(B2(e.v,t))))}function Zee(e,t){const n=j7(e,t);if(n!==void 0)return n%12===6&&He("math"),ln(wd(6-n),wd(n));$7(e,t);const o=Math.cos(B2(e.v,t));return Math.abs(o)<1e-16&&He("math"),Rt(Math.tan(B2(e.v,t)))}function D7(e,t,n,o,i){if(t2(e))for(const s of n){const r=o(s);if(r&&_u(r,e))return V4(s,t)}return Rt(iH(i(e.v),t))}const B7=(e,t)=>Array.from({length:t-e+1},(n,o)=>e+o);function Jee(e,t){return Math.abs(e.v)>1+1e-15&&He("math"),D7(e,t,B7(-6,6),n=>wd(6-n),n=>Math.asin(Math.max(-1,Math.min(1,n))))}function ZE(e,t){return Math.abs(e.v)>1+1e-15&&He("math"),D7(e,t,B7(0,12),wd,n=>Math.acos(Math.max(-1,Math.min(1,n))))}function sH(e,t){return D7(e,t,B7(-5,5),n=>ln(wd(6-n),wd(n)),Math.atan)}function rH(e,t,n){t.v===0&&e.v===0&&He("math");try{if(t2(t)&&t2(e)){if(t.v===0)return V4(e.v>0?6:-6,n);const o=sH(ln(e,t),n);if(t2(o))return t.v>0?o:e.v>=0?Un(o,V4(12,n)):Un(o,V4(-12,n))}}catch(o){if(!(o instanceof hr))throw o}return Rt(iH(Math.atan2(e.v,t.v),n))}function Qee(e,t,n){if(t===n)return e;const o={deg:_t(180),rad:P7,gra:_t(200)};return Nt(e,ln(o[n],o[t]))}const Ot=e=>({k:"num",re:e,im:hn}),Is=(e,t)=>({k:"num",re:e,im:t}),ete=Is(hn,Ui),bc=e=>On(e.im);function Ps(e){return e.k==="multi"?e.vals[0]:(e.k!=="num"&&He("syntax"),e)}function _n(e){const t=Ps(e);return bc(t)||He("math"),t.re}const tte=e=>Is(Ho(e.re),Ho(e.im)),nte=(e,t)=>Is(Un(e.re,t.re),Un(e.im,t.im)),ote=(e,t)=>Is(si(e.re,t.re),si(e.im,t.im));function nm(e,t){return bc(e)&&bc(t)?Ot(Nt(e.re,t.re)):Is(si(Nt(e.re,t.re),Nt(e.im,t.im)),Un(Nt(e.re,t.im),Nt(e.im,t.re)))}function s5(e,t){if(bc(t))return Is(ln(e.re,t.re),ln(e.im,t.re));const n=Un(Nt(t.re,t.re),Nt(t.im,t.im));return Is(ln(Un(Nt(e.re,t.re),Nt(e.im,t.im)),n),ln(si(Nt(e.im,t.re),Nt(e.re,t.im)),n))}const ite=e=>Is(e.re,Ho(e.im)),hw=e=>bc(e)?uw(e.re):lr(Un(Nt(e.re,e.re),Nt(e.im,e.im))),aH=(e,t)=>rH(e.im,e.re,t),ste=(e,t,n)=>Is(Nt(e,BS(t,n)),Nt(e,DS(t,n)));function lH(e,t){if(bc(e))return e.re.v>=0?Ot(lr(e.re)):(t||He("math"),Is(hn,lr(Ho(e.re))));const n=hw(e),o=lr(ln(Un(n,e.re),_t(2))),i=lr(ln(si(n,e.re),_t(2)));return Is(o,e.im.v<0?Ho(i):i)}function rte(e,t,n){if(bc(e)&&bc(t))if(e.re.v<0&&n&&!ka(t.re)){const l=ms(t.re);if(l&&l.d===2n)return JE(lH(e,!0),Number(l.n))}else return Ot(Mg(e.re,t.re));const o=bc(t)?ju(t.re):void 0;if(o!==void 0&&Math.abs(o)<=256)return JE(e,o);n||He("math"),On(e.re)&&On(e.im)&&He("math");const i=Math.log(hw(e).v),s=Math.atan2(e.im.v,e.re.v),r=t.re.v*i-t.im.v*s,a=t.re.v*s+t.im.v*i;return Is(Rt(Math.exp(r)*Math.cos(a)),Rt(Math.exp(r)*Math.sin(a)))}function JE(e,t){let n=Ot(Ui),o=e,i=Math.abs(t);for(;i>0;)i&1&&(n=nm(n,o)),i>>=1,i&&(o=nm(o,o));return t<0?s5(Ot(Ui),n):n}const Md=e=>({k:"mat",m:e}),pd=e=>({k:"vec",v:e}),wm=e=>{var t;return[e.m.length,((t=e.m[0])==null?void 0:t.length)??0]};function QE(e,t,n){const[o,i]=wm(e),[s,r]=wm(t);return(o!==s||i!==r)&&He("dimension"),Md(e.m.map((a,l)=>a.map((c,u)=>n>0?Un(c,t.m[l][u]):si(c,t.m[l][u]))))}function R0(e,t){const[n,o]=wm(e),[i,s]=wm(t);return o!==i&&He("dimension"),Md(Array.from({length:n},(r,a)=>Array.from({length:s},(l,c)=>{let u=hn;for(let h=0;h<o;h++)u=Un(u,Nt(e.m[a][h],t.m[h][c]));return u})))}const G4=(e,t)=>Md(e.m.map(n=>n.map(o=>Nt(o,t)))),ate=(e,t)=>Md(e.m.map(n=>n.map(t))),lte=e=>Md(Array.from({length:wm(e)[1]},(t,n)=>e.m.map(o=>o[n]))),O7=e=>Md(Array.from({length:e},(t,n)=>Array.from({length:e},(o,i)=>n===i?Ui:hn)));function cH(e){const[t,n]=wm(e);t!==n&&He("dimension");const o=e.m.map(s=>s.slice());let i=Ui;for(let s=0;s<t;s++){const r=I7(o,s,s);if(r<0)return hn;r!==s&&([o[r],o[s]]=[o[s],o[r]],i=Ho(i)),i=Nt(i,o[s][s]);for(let a=s+1;a<t;a++){const l=ln(o[a][s],o[s][s]);if(!On(l))for(let c=s;c<t;c++)o[a][c]=si(o[a][c],Nt(l,o[s][c]))}}return i}function I7(e,t,n){let o=-1;for(let i=n;i<e.length;i++)On(e[i][t])||Math.abs(e[i][t].v)<1e-14||(o<0||Math.abs(e[i][t].v)>Math.abs(e[o][t].v))&&(o=i);return o}function cte(e){const[t,n]=wm(e);t!==n&&He("dimension");const o=e.m.map((i,s)=>[...i,...O7(t).m[s]]);for(let i=0;i<t;i++){const s=I7(o,i,i);s<0&&He("math"),[o[s],o[i]]=[o[i],o[s]];const r=o[i][i];o[i]=o[i].map(a=>ln(a,r));for(let a=0;a<t;a++){if(a===i||On(o[a][i]))continue;const l=o[a][i];o[a]=o[a].map((c,u)=>si(c,Nt(l,o[i][u])))}}return Md(o.map(i=>i.slice(t)))}function uH(e){const t=e.length,n=e.map(r=>r.slice());let o=0;const i=[];for(let r=0;r<t&&o<t;r++){const a=I7(n,r,o);if(a<0)continue;[n[a],n[o]]=[n[o],n[a]];const l=n[o][r];n[o]=n[o].map(c=>ln(c,l));for(let c=0;c<t;c++){if(c===o||On(n[c][r]))continue;const u=n[c][r];n[c]=n[c].map((h,d)=>si(h,Nt(u,n[o][d])))}i.push(r),o++}for(let r=o;r<t;r++)if(!On(n[r][t])&&Math.abs(n[r][t].v)>1e-12)return"none";if(o<t)return"infinite";const s=Array(t);return i.forEach((r,a)=>s[r]=n[a][t]),s}function ej(e,t,n){return e.v.length!==t.v.length&&He("dimension"),pd(e.v.map((o,i)=>n>0?Un(o,t.v[i]):si(o,t.v[i])))}function F7(e,t){return e.v.length!==t.v.length&&He("dimension"),e.v.reduce((n,o,i)=>Un(n,Nt(o,t.v[i])),hn)}function hH(e,t){if(e.v.length===2&&t.v.length===2)return hH(pd([...e.v,hn]),pd([...t.v,hn]));(e.v.length!==3||t.v.length!==3)&&He("dimension");const[n,o,i]=e.v,[s,r,a]=t.v;return pd([si(Nt(o,a),Nt(i,r)),si(Nt(i,s),Nt(n,a)),si(Nt(n,r),Nt(o,s))])}const r5=e=>lr(F7(e,e));function ute(e){const t=r5(e);return On(t)&&He("math"),pd(e.v.map(n=>ln(n,t)))}function hte(e,t,n,o){const i=Nt(r5(e),r5(t));return On(i)&&He("math"),o(ln(F7(e,t),i),n)}const dte={k:3,M:6,G:9,T:12,P:15,m:-3,μ:-6,n:-9,p:-12,f:-15},pte=["m","μ","n","p","f","k","M","G","T","P"],xm=e=>E7(e)??He("math"),Mt=e=>Ot(e);function Qa(e,t){return(e<-(2n**31n)||e>=(t===10?2n**31n:2n**32n))&&He("math"),_t(BigInt.asIntN(32,e))}function OS(e,t,n){const o=n??t.base;if(o){(e.e10||e.rec||e.dms||e.s.includes("."))&&He("syntax");const s="0123456789ABCDEF".slice(0,o);[...e.s].every(a=>s.includes(a))||He("syntax");const r=BigInt(o===10?e.s:`0${o===16?"x":o===8?"o":"b"}${e.s}`);return o!==10&&r>=2n**32n&&He("math"),Qa(r,o===10?10:o)}/[A-F]/.test(e.s)&&He("syntax");let i;if(e.rec){const[s,r=""]=e.s.split("."),a=BigInt((s||"0")+r+e.rec),l=BigInt((s||"0")+r);i=_t(a-l,10n**BigInt(r.length)*(10n**BigInt(e.rec.length)-1n))}else i=L7(e.s);if(e.e10){const s=ju(_n(Vi(e.e10,t)));(s===void 0||Math.abs(s)>500)&&He("syntax"),i=Nt(i,Mg(_t(10),_t(s)))}if(e.dms){const[s,r]=e.dms.map(a=>OS(a,t));s&&(i=Un(i,ln(s,_t(60)))),r&&(i=Un(i,ln(r,_t(3600))))}return i}function mte(e,t){if(/^[A-FMxyz]$/.test(e))return t.vars[e]??Mt(hn);switch(e){case"Ans":return t.ans;case"PreAns":return t.preAns;case"π":return Mt(P7);case"e":return Mt(Rt(Math.E));case"i":return t.complex||He("syntax"),ete;case"Ran#":return Mt(_t(Math.floor(t.random()*1e3),1e3))}return e.startsWith("Mat")?t.mats[e]??He("variable"):e.startsWith("Vct")?t.vecs[e]??He("variable"):e.startsWith("c:")?Mt(fte(Number(e.slice(2)))):e.startsWith("s:")?(t.stat||He("syntax"),Mt(t.stat(e.slice(2)))):He("syntax")}function fte(e){const t=ZR[e-1].v,n=L7(t.replace(/^-/,""));return t.startsWith("-")?Ho(n):n}function bM(e,t){(t.v<=0||e.v<=0||e.v===1)&&He("math");const n=Math.log(t.v)/Math.log(e.v);if(ms(e)&&ms(t))for(let o=1;o<=12;o++){const i=Math.round(n*o);if(Math.abs(i/o-n)>1e-9)continue;const s=_t(i,o);try{const r=Mg(e,s);if(r.x&&_u(r,t))return s}catch(r){if(!(r instanceof hr))throw r}}return Rt(n)}function gte(e){const t=ju(e);(t===void 0||t<0||t>69||!ka(e))&&He("math");let n=1n;for(let o=2n;o<=BigInt(t);o++)n*=o;return _t(n)}function yte(e,t,n){const o=ju(e),i=ju(t);(o===void 0||i===void 0||!ka(e)||!ka(t)||o<0||i<0||i>o||o>=1e10)&&He("math");let s=1n;for(let r=0;r<i;r++)s*=BigInt(o-r);if(n){let r=1n;for(let a=2n;a<=BigInt(i);a++)r*=a;s/=r}return s<10n**30n?_t(s):Rt(Number(s))}function tj(e,t){return eb(e,t)}function Vi(e,t){switch(e.k){case"lit":return Mt(OS(e,t));case"sym":return mte(e.n,t);case"un":{if(e.op==="neg")return bte(Vi(e.a,t),t);const n={"p:d":10,"p:h":16,"p:b":2,"p:o":8}[e.op];return(!n||!t.base)&&He("syntax"),e.a.k==="lit"?Mt(OS(e.a,t,n)):Vi(e.a,t)}case"post":return vte(e.op,Vi(e.a,t),t);case"bin":return kte(e.op,e.a,e.b,t);case"call":return Ste(e.f,e.a,t);case"calc":return Cte(e,t);case"rel":return He("syntax")}}function bte(e,t){if(e.k==="mat")return G4(e,_t(-1));if(e.k==="vec")return pd(e.v.map(Ho));const n=Ps(e);return t.base?Mt(Qa(-xm(n.re),t.base)):tte(n)}function vte(e,t,n){if(t.k==="mat"){if(e==="²")return R0(t,t);if(e==="³")return R0(R0(t,t),t);if(e==="⁻¹")return On(cH(t))&&He("math"),cte(t);He("syntax")}t.k==="vec"&&He("syntax");const o=Ps(t),i=()=>_n(o);switch(e){case"²":return nm(o,o);case"³":return nm(nm(o,o),o);case"⁻¹":return On(o.re)&&On(o.im)&&He("math"),s5(Ot(Ui),o);case"!":return Mt(gte(i()));case"%":return s5(o,Ot(_t(100)));case"deg":case"rad":case"gra":return Mt(Qee(i(),e,n.angle));case"dms":return o;case"→pol":case"→rect":return n.complex||He("syntax"),o;case"s:x̂":case"s:ŷ":case"s:x̂1":case"s:x̂2":return n.estimate||He("syntax"),n.estimate(e.slice(2),i())}if(e.startsWith("e:"))return nm(o,Ot(Mg(_t(10),_t(dte[e.slice(2)]))));if(e.startsWith("v:")){const s=JR[Number(e.slice(2))-1],r=i();if(s.off==="f2c")return Mt(ln(si(r,_t(32)),_t(9,5)));if(s.off==="c2f")return Mt(Un(Nt(r,_t(9,5)),_t(32)));const a=L7(s.f);return Mt(s.inv?ln(r,a):Nt(r,a))}return He("syntax")}function kte(e,t,n,o){const i=Vi(t,o),s=Vi(n,o);if(o.base)return wte(e,_n(i),_n(s),o.base);if(i.k==="mat"||s.k==="mat")return xte(e,i,s);if(i.k==="vec"||s.k==="vec")return Mte(e,i,s);const r=Ps(i),a=Ps(s);switch(e){case"+":return nte(r,a);case"−":return ote(r,a);case"×":case"imul":return nm(r,a);case"÷":case"frac":return On(a.re)&&On(a.im)&&He("math"),s5(r,a);case"^":return rte(r,a,o.complex);case"nPr":case"nCr":return Mt(yte(_n(r),_n(a),e==="nCr"));case"∠":return o.complex||He("syntax"),ste(_n(r),_n(a),o.angle);case"÷R":{const l=xm(_n(r)),c=xm(_n(a));return(c===0n||l<0n||c<0n)&&He("math"),{k:"multi",labels:["Q","R"],vals:[Mt(_t(l/c)),Mt(_t(l%c))]}}}return He("syntax")}function wte(e,t,n,o){const i=xm(t),s=xm(n);switch(e){case"+":return Mt(Qa(i+s,o));case"−":return Mt(Qa(i-s,o));case"×":case"imul":return Mt(Qa(i*s,o));case"÷":case"frac":return s===0n&&He("math"),Mt(Qa(i/s,o));case"and":return Mt(Qa(BigInt.asIntN(32,i&s),o));case"or":return Mt(Qa(BigInt.asIntN(32,i|s),o));case"xor":return Mt(Qa(BigInt.asIntN(32,i^s),o));case"xnor":return Mt(Qa(BigInt.asIntN(32,~(i^s)),o))}return He("syntax")}function xte(e,t,n){if(t.k==="mat"&&n.k==="mat"){if(e==="+")return QE(t,n,1);if(e==="−")return QE(t,n,-1);if(e==="×"||e==="imul")return R0(t,n);He("syntax")}if(t.k==="mat"&&n.k==="num"&&(e==="×"||e==="imul"))return G4(t,_n(n));if(n.k==="mat"&&t.k==="num"&&(e==="×"||e==="imul"))return G4(n,_n(t));if(t.k==="mat"&&n.k==="num"&&e==="^"){const o=ju(_n(n));(o===void 0||o<0||o>99)&&He("math");let i=O7(t.m.length);t.m.length!==t.m[0].length&&He("dimension");for(let s=0;s<o;s++)i=R0(i,t);return i}if(t.k==="mat"&&n.k==="num"&&(e==="÷"||e==="frac"))return G4(t,ln(Ui,_n(n)));if(t.k==="mat"&&n.k==="vec"&&(e==="×"||e==="imul")){const o=R0(t,Md(n.v.map(i=>[i])));return pd(o.m.map(i=>i[0]))}return He("dimension")}function Mte(e,t,n){if(t.k==="vec"&&n.k==="vec"){if(e==="+")return ej(t,n,1);if(e==="−")return ej(t,n,-1);if(e==="×"||e==="imul")return hH(t,n);if(e==="dot")return Mt(F7(t,n));He("syntax")}const o=(i,s)=>pd(i.v.map(r=>Nt(r,s)));if(t.k==="vec"&&n.k==="num"){if(e==="×"||e==="imul")return o(t,_n(n));if(e==="÷"||e==="frac")return o(t,ln(Ui,_n(n)))}return n.k==="vec"&&t.k==="num"&&(e==="×"||e==="imul")?o(n,_n(t)):He("dimension")}function Ste(e,t,n){const o=()=>t.map(l=>Vi(l,n)),i=()=>(t.length!==1&&He("syntax"),Vi(t[0],n)),s=()=>_n(i()),r=()=>{t.length!==2&&He("syntax");const[l,c]=o();return[_n(l),_n(c)]},a=l=>Mt(Rt(l(s().v)));switch(e){case"sin(":return Mt(DS(s(),n.angle));case"cos(":return Mt(BS(s(),n.angle));case"tan(":return Mt(Zee(s(),n.angle));case"sin⁻¹(":return Mt(Jee(s(),n.angle));case"cos⁻¹(":return Mt(ZE(s(),n.angle));case"tan⁻¹(":return Mt(sH(s(),n.angle));case"sinh(":return a(Math.sinh);case"cosh(":return a(Math.cosh);case"tanh(":return a(Math.tanh);case"sinh⁻¹(":return a(Math.asinh);case"cosh⁻¹(":{const l=s();return l.v<1&&He("math"),Mt(Rt(Math.acosh(l.v)))}case"tanh⁻¹(":{const l=s();return Math.abs(l.v)>=1&&He("math"),Mt(Rt(Math.atanh(l.v)))}case"log(":{if(t.length===2){const[l,c]=r();return Mt(bM(l,c))}return Mt(bM(_t(10),s()))}case"logab":{const[l,c]=r();return Mt(bM(l,c))}case"ln(":{const l=s();return l.v<=0&&He("math"),Mt(_u(l,Ui)?hn:Rt(Math.log(l.v)))}case"√(":return lH(Ps(i()),n.complex);case"∛(":return Mt($S(s(),3));case"root":{const[l,c]=r(),u=ju(l);return u!==void 0&&ka(l)&&u>0?Mt($S(c,u)):(On(l)&&He("math"),Mt(Mg(c,ln(Ui,l))))}case"mixed":{const[l,c,u]=o().map(_n),h=ln(c,u);return Mt(l.v<0?si(l,h):Un(l,h))}case"Abs(":{const l=i();return l.k==="mat"?ate(l,uw):l.k==="vec"?Mt(r5(l)):Mt(hw(Ps(l)))}case"Pol(":{const[l,c]=r();return{k:"multi",labels:["r","θ"],vals:[Mt(lr(Un(Nt(l,l),Nt(c,c)))),Mt(rH(c,l,n.angle))]}}case"Rec(":{const[l,c]=r();return{k:"multi",labels:["x","y"],vals:[Mt(Nt(l,BS(c,n.angle))),Mt(Nt(l,DS(c,n.angle)))]}}case"GCD(":case"LCM(":{t.length<2&&He("syntax");const l=o().map(u=>{const h=_n(u);return(!ka(h)||Math.abs(h.v)>=1e10)&&He("math"),xm(h)});let c=l[0];for(const u of l.slice(1))if(e==="GCD(")c=tj(c,u);else{const h=tj(c,u);c=h===0n?0n:(c<0n?-c:c)/h*(u<0n?-u:u)}return Mt(_t(c<0n?-c:c))}case"Int(":{const l=s(),c=ms(l);return Mt(c?_t(c.n/c.d):Rt(Math.trunc(l.v)))}case"Intg(":{const l=s(),c=ms(l);if(c){let u=c.n/c.d;return c.n<0n&&c.n%c.d!==0n&&(u-=1n),Mt(_t(u))}return Mt(Rt(Math.floor(l.v)))}case"RanInt#(":{const[l,c]=r();return(!ka(l)||!ka(c)||l.v>c.v)&&He("math"),Mt(_t(Math.floor(l.v+n.random()*(c.v-l.v+1))))}case"Rnd(":return Mt(n.round(s()));case"Arg(":return Mt(aH(Ps(i()),n.angle));case"Conjg(":return ite(Ps(i()));case"ReP(":return Mt(Ps(i()).re);case"ImP(":return Mt(Ps(i()).im);case"det(":{const l=i();return l.k!=="mat"&&He("syntax"),Mt(cH(l))}case"Trn(":{const l=i();return l.k!=="mat"&&He("syntax"),lte(l)}case"Identity(":{const l=ju(s());return(l===void 0||l<1||l>4)&&He("argument"),O7(l)}case"UnitV(":{const l=i();return l.k!=="vec"&&He("syntax"),ute(l)}case"Angle(":{t.length!==2&&He("syntax");const[l,c]=o();return(l.k!=="vec"||c.k!=="vec")&&He("syntax"),Mt(hte(l,c,n.angle,ZE))}case"Not(":case"Neg(":{n.base||He("syntax");const l=xm(s());return Mt(Qa(BigInt.asIntN(32,e==="Not("?~l:-l),n.base))}}return He("syntax")}function Cte(e,t){const n=t.vars.x,o=i=>(t.vars.x=Ot(typeof i=="number"?Rt(i):i),_n(Vi(e.e,t)));try{const i=_n(Vi(e.a,t));if(e.f==="diff")return Mt(hl(Rt(Uee(a=>o(a).v,i.v))));const s=_n(Vi(e.b,t));if(e.f==="int")return Mt(Rt(Gee(a=>o(a).v,i.v,s.v,t.deadline)));(!ka(i)||!ka(s)||s.v<i.v||s.v-i.v>1e6)&&He("math");let r=e.f==="sum"?hn:Ui;for(let a=i.v;a<=s.v;a++){(a&255)===0&&Date.now()>t.deadline&&He("timeout");const l=o(_t(a));r=e.f==="sum"?Un(r,l):Nt(r,l)}return Mt(r)}finally{n?t.vars.x=n:delete t.vars.x}}const dw={io:"MM",angle:"deg",fmt:{k:"norm",n:1},engSym:!1,frac:"improper",cplx:"rect",freq:!1,eqComplex:!1,tableG:!0,recur:!1,comma:!1,sep:!1},fo=e=>[...e].map(t=>Bt(t==="-"?"neg":t)),rd=e=>e<0n?-e:e,lu=e=>String(rd(e)).length;function vM(e,t){if(!t.sep)return fo(e);const n=/^(-?)(\d+)(.*)$/.exec(e);if(!n)return fo(e);const o=[];for(let s=n[2].length;s>0;s-=3)o.unshift(n[2].slice(Math.max(0,s-3),s));const i=fo(n[1]);return o.forEach((s,r)=>{r&&i.push(Bt("sep")),i.push(...fo(s))}),[...i,...fo(n[3])]}function IS(e,t){const[n,o]=Math.abs(e).toExponential(t-1).split("e");return[n,Number(o)]}const a5=e=>e.includes(".")?e.replace(/0+$/,"").replace(/\.$/,""):e;function kM(e,t,n){const[o,i]=IS(e,t),s=fo((e<0?"-":"")+(n?o:a5(o)));return s.push(ul("e10",[fo(String(i))])),s}function H0(e,t,n){if(e===0&&n===void 0&&t.fmt.k!=="fix"&&t.fmt.k!=="sci")return[Bt("0")];if(n!==void 0){const u=t.fmt.k==="sci"&&t.fmt.n||10,[h,d]=e===0?["0",0]:IS(e,u);let f=Math.floor(d/3)*3+n*3;e===0&&(f=n*3);const g=Number(h)*10**(d-f);let v=Math.abs(g).toFixed(Math.max(0,Math.min(20,u-String(Math.floor(Math.abs(g))).length)));v=t.fmt.k==="fix"?Math.abs(g).toFixed(t.fmt.n):a5(v);const b=vM((e<0?"-":"")+v,t),k=t.engSym?{3:"k",6:"M",9:"G",12:"T",15:"P",[-3]:"m",[-6]:"μ",[-9]:"n",[-12]:"p",[-15]:"f"}[f]:void 0;return k?b.push(Bt(`e:${k}`)):b.push(ul("e10",[fo(String(f))])),b}const o=Math.abs(e),i=t.fmt;if(i.k==="sci")return kM(e,i.n||10,!0);if(i.k==="fix"){if(o>=1e10)return kM(e,10,!1);const u=o.toFixed(i.n);return vM((e<0&&Number(u)!==0?"-":"")+u,t)}const s=i.n===1?.01:1e-9,[r,a]=IS(e,10);if(a>=10||o<s)return kM(e,10,!1);const c=(+`${r}e${a}`).toFixed(Math.max(0,9-a));return vM((e<0?"-":"")+a5(c),t)}function Tte(e,t){if(e.d===1n)return lu(e.n)<=10?fo(String(e.n)):void 0;const n=e.n<0n,o=rd(e.n);if(t&&o>e.d){const i=o/e.d,s=o%e.d;return lu(i)+lu(s)+lu(e.d)>10?void 0:[...n?[Bt("neg")]:[],ul("mixed",[fo(String(i)),fo(String(s)),fo(String(e.d))])]}if(!(lu(o)+lu(e.d)>10))return[...n?[Bt("neg")]:[],ul("frac",[fo(String(o)),fo(String(e.d))])]}const _te=(e,t)=>e/eb(e,t)*t;function Ate(e){if(e.length>2||e.some(o=>o.pi))return;const t=e.reduce((o,i)=>_te(o,i.q.d),1n);if(t>=100n)return;const n=[];for(const[o,i]of e.entries()){const s=i.q.n*t/i.q.d;if(rd(s)>=100n||i.r>=1000n)return;s<0n?n.push(Bt(o?"−":"neg")):o&&n.push(Bt("+")),i.r===1n?n.push(...fo(String(rd(s)))):(rd(s)!==1n&&n.push(...fo(String(rd(s)))),n.push(ul("sqrt",[fo(String(i.r))])))}return t===1n?n:e.length===1&&n[0].k==="t"&&n[0].t==="neg"?[Bt("neg"),ul("frac",[n.slice(1),fo(String(t))])]:[ul("frac",[n,fo(String(t))])]}function Nte(e,t){if(e.r!==1n)return;const{n,d:o}=e.q,i=n<0n?[Bt("neg")]:[],s=rd(n),r=s===1n?[Bt("π")]:[...fo(String(s)),Bt("π")];if(o===1n)return lu(s)<=10?[...i,...r]:void 0;if(!(lu(s)+lu(o)>10)&&!(t&&s>o))return[...i,ul("frac",[r,fo(String(o))])]}function Pte(e,t,n=!1){const o=hl(e);if(!o.x)return;if(!o.x.length)return[Bt("0")];const i=t.frac==="mixed"!==n,s=ms(o);return s?Tte(s,i):o.x.length===1&&o.x[0].pi?Nte(o.x[0],i):Ate(o.x)}function Lte(e){const t=ms(hl(e));if(!t||t.d===1n)return;let n=t.d,o=0,i=0;for(;n%2n===0n;)n/=2n,o++;for(;n%5n===0n;)n/=5n,i++;if(n===1n)return;const s=Math.max(o,i),r=rd(t.n),a=r/t.d;let l=r%t.d,c="";for(let d=0;d<s;d++)l*=10n,c+=String(l/t.d),l%=t.d;const u=l;let h="";do if(l*=10n,h+=String(l/t.d),l%=t.d,h.length>10)return;while(l!==u);if(!(String(a).length+c.length+h.length>10))return[...t.n<0n?[Bt("neg")]:[],...fo(`${a}.${c}`),ul("rec",[fo(h)])]}function Ete(e){const t=e<0;let n=Math.abs(e);if(n>=1e7)return H0(e,{...dw});let o=Math.floor(n);n=(n-o)*60;let i=Math.floor(n+1e-9),s=(n-i)*60;const r=Math.max(0,10-String(o).length-String(i).length-2);return s=Number(s.toFixed(r)),s>=60&&(s-=60,i++),i>=60&&(i-=60,o++),[...t?[Bt("neg")]:[],...fo(String(o)),Bt("dms"),...fo(String(i)),Bt("dms"),...fo(a5(s.toFixed(r))),Bt("dms")]}function l0(e,t,n={k:"auto"}){const o=t.io==="MM"||t.io==="LL";if(n.k==="dms")return Ete(e.v);if(n.k==="recur")return Lte(e)??H0(e.v,t);if(n.k==="dec")return H0(e.v,t,n.eng);if(n.k==="exact"||n.k==="other"||o){const i=Pte(e,t,n.k==="other");if(i&&(t.fmt.k==="norm"||!ka(hl(e))))return i}return H0(e.v,t)}function jte(e,t,n={k:"auto"},o){if(bc(e)&&!o)return l0(e.re,t,n);if(o??t.cplx==="polar"){const a=hw(e),l=aH(e,t.angle);return[...l0(a,t,n),Bt("∠"),...l0(l,t,n)]}const i=On(e.re)?[]:l0(e.re,t,n),s=l0(uw(e.im),t,n);i.length?i.push(Bt(e.im.v<0?"−":"+")):e.im.v<0&&i.push(Bt("neg"));const r=s.length===1&&s[0].k==="t"&&s[0].t==="1";return[...i,...r?[]:s,Bt("i")]}function $te(e,t){const n=[e[0]];for(let o=1;o<e.length-1;o++)n.push(Un(e[o],Nt(n[o-1],t)));return n}const dH=(e,t)=>e.reduce((n,o)=>Un(Nt(n,t),o),hn);function Dte(e){const t=e.map(ms);if(t.some(a=>!a))return;const n=t.reduce((a,l)=>a/eb(a,l.d)*l.d,1n),o=t.map(a=>a.n*n/a.d);if(o[o.length-1]===0n)return hn;const i=a=>{if(a=a<0n?-a:a,a>10n**9n)return;const l=[];for(let c=1n;c*c<=a;c++)a%c===0n&&l.push(c,a/c);return l},s=i(o[o.length-1]),r=i(o[0]);if(!(!s||!r||s.length*r.length>2e4))for(const a of s)for(const l of r)for(const c of[1n,-1n]){const u=_t(c*a,l);if(On(dH(e,u)))return u}}function Bte(e,t,n){const o=si(Nt(t,t),Nt(_t(4),Nt(e,n))),i=Nt(_t(2),e),s=ln(Ho(t),i);if(On(o))return[Ot(s)];if(o.v>0){const a=ln(lr(o),i),l=[Un(s,a),si(s,a)];return l[0].v<l[1].v&&l.reverse(),l.map(Ot)}const r=uw(ln(lr(Ho(o)),i));return[Is(s,r),Is(s,Ho(r))]}function pH(e,t){On(e[0])&&He("math");let n=e;const o=[];for(;n.length>3;){const f=Dte(n);if(!f)break;o.push(Ot(f)),n=$te(n,f)}let i;n.length===3?i=Bte(n[0],n[1],n[2]):n.length===2?i=[Ot(ln(Ho(n[1]),n[0]))]:i=Yee(n.map(f=>f.v)).map(([f,g])=>Math.abs(g)<1e-10*Math.max(1,Math.abs(f))?Ot(hl(Rt(f))):Is(hl(Rt(f)),hl(Rt(g))));const s=[...o,...i],r=f=>On(f.im),a=s.filter(r).sort((f,g)=>g.re.v-f.re.v),l=[];for(const f of a)l.some(g=>_u(g.re,f.re))||l.push(f);const c=s.filter(f=>!r(f)).sort((f,g)=>g.re.v-f.re.v||g.im.v-f.im.v);for(const f of c)l.some(g=>_u(g.re,f.re)&&_u(g.im,f.im))||l.push(f);const u=t?l:l.filter(r),h=[],d=f=>dH(e,f);if(e.length===3){const f=ln(Ho(e[1]),Nt(_t(2),e[0]));h.push({kind:e[0].v>0?"min":"max",x:f,y:d(f)})}else if(e.length===4){const[f,g,v]=e,b=si(Nt(g,g),Nt(_t(3),Nt(f,v)));if(b.v>0&&!On(b)){const k=lr(b),w=ln(si(Ho(g),k),Nt(_t(3),f)),x=ln(Un(Ho(g),k),Nt(_t(3),f)),[S,_]=w.v<x.v?[w,x]:[x,w],T=f.v>0?"max":"min";h.push({kind:T,x:S,y:d(S)},{kind:T==="max"?"min":"max",x:_,y:d(_)})}}return{roots:u,extrema:h}}function Ote(e,t){On(e[0])&&He("math");const n=pH(e,!1).roots.map(u=>u.re).sort((u,h)=>u.v-h.v),o=t===">"||t==="<",i=u=>t===">"||t==="≥"?u>0:u<0,s=u=>e.reduce((h,d)=>h*u+d.v,0),r=[-1/0,...n.map(u=>u.v),1/0],a=[];for(let u=0;u+1<r.length;u++){const[h,d]=[r[u],r[u+1]],f=h===-1/0?d===1/0?0:d-1-Math.abs(d):d===1/0?h+1+Math.abs(h):(h+d)/2;a.push(i(s(f)))}const l=[];for(let u=0;u<a.length;u++){if(!a[u])continue;let h=u;if(!o)for(;h+1<a.length&&a[h+1];)h++;l.push({lo:u>0?n[u-1]:void 0,loIn:!o,hi:h<n.length?n[h]:void 0,hiIn:!o}),u=h}if(o||n.forEach((u,h)=>{!a[h]&&!a[h+1]&&l.push({eq:u})}),!l.length)return"none";if(l.length===1&&!("eq"in l[0])&&!l[0].lo&&!l[0].hi)return"all";const c=u=>"eq"in u?u.eq.v:u.lo?u.lo.v:-1/0;return l.sort((u,h)=>c(u)-c(h))}function Ite(e){return uH(e)}const mH=["1var","lin","quad","log","exp","abexp","pow","inv","group"],R7=e=>e!=="1var"&&e!=="group";function Fte(e){const t=e.filter(([,l])=>l>0).sort((l,c)=>l[0]-c[0]),n=t.reduce((l,[,c])=>l+c,0),o=l=>{const c=u=>{let h=0;for(const[d,f]of t)if(h+=f,u<=h)return d;return t[t.length-1][0]};return Number.isInteger(l)?c(l):(c(Math.floor(l))+c(Math.ceil(l)))/2},i=o((n+1)/2),s=Math.floor(n/2);if(n===1)return[t[0][0],i,t[0][0]];const r=o((s+1)/2),a=o(n-s+(s+1)/2);return[r,i,a]}function Rte(e){var f,g;const t=e.map(v=>{var b,k;return{a:v.x.v,b:((b=v.y)==null?void 0:b.v)??v.x.v,f:((k=v.f)==null?void 0:k.v)??1}}).sort((v,b)=>v.a-b.a);(!t.length||t.some(v=>!(v.b>v.a)||v.f<0))&&He("math");const n=t.reduce((v,b)=>v+b.f,0);n<=0&&He("math");const o=v=>(v.a+v.b)/2,i=t.reduce((v,b)=>v+b.f*o(b),0),s=t.reduce((v,b)=>v+b.f*o(b)**2,0),r=i/n,a=Math.max(0,s/n-r*r),l={n,x̄:r,Σx:i,"Σx²":s,"σ²x":a,σx:Math.sqrt(a)};n>1&&(l["s²x"]=a*n/(n-1),l.sx=Math.sqrt(l["s²x"]));const c=v=>{let b=0;for(const k of t){if(k.f>0&&b+k.f>=v)return k.a+(v-b)/k.f*(k.b-k.a);b+=k.f}return t[t.length-1].b};l.Q1=c(n/4),l.Med=c(n/2),l.Q3=c(3*n/4),l.ΔQ=l.Q3-l.Q1;let u=0;t.forEach((v,b)=>{v.f>t[u].f&&(u=b)});const h=t[u].f-(((f=t[u-1])==null?void 0:f.f)??0),d=t[u].f-(((g=t[u+1])==null?void 0:g.f)??0);return l.Mo=t[u].a+(h+d>0?h/(h+d):.5)*(t[u].b-t[u].a),l.minX=t[0].a,l.maxX=t[t.length-1].b,l.R=l.maxX-l.minX,l}function fH(e,t){if(t==="group")return Rte(e);const n=e.map(L=>{var A,D;return{x:L.x.v,y:((A=L.y)==null?void 0:A.v)??0,f:((D=L.f)==null?void 0:D.v)??1}});n.some(L=>L.f<0)&&He("math");const o=n.reduce((L,A)=>L+A.f,0);o<=0&&He("math");const i=L=>n.reduce((A,D)=>A+L(D)*D.f,0),s=i(L=>L.x),r=i(L=>L.x*L.x),a=s/o,l=Math.max(0,r/o-a*a),c={n:o,x̄:a,Σx:s,"Σx²":r,"σ²x":l,σx:Math.sqrt(l)};o>1&&(c["s²x"]=l*o/(o-1),c.sx=Math.sqrt(c["s²x"]));const u=n.map(L=>L.x);if(c.minX=Math.min(...u),c.maxX=Math.max(...u),t==="1var"){const[L,A,D]=Fte(n.map(q=>[q.x,q.f]));return Object.assign(c,{Q1:L,Med:A,Q3:D}),c}const h=i(L=>L.y),d=i(L=>L.y*L.y),f=h/o,g=Math.max(0,d/o-f*f);Object.assign(c,{ȳ:f,Σy:h,"Σy²":d,Σxy:i(L=>L.x*L.y),"Σx³":i(L=>L.x**3),"Σx²y":i(L=>L.x*L.x*L.y),"Σx⁴":i(L=>L.x**4),"σ²y":g,σy:Math.sqrt(g),minY:Math.min(...n.map(L=>L.y)),maxY:Math.max(...n.map(L=>L.y))}),o>1&&(c["s²y"]=g*o/(o-1),c.sy=Math.sqrt(c["s²y"]));const v={lin:L=>L,quad:L=>L,log:Math.log,exp:L=>L,abexp:L=>L,pow:Math.log,inv:L=>1/L}[t],b={lin:L=>L,quad:L=>L,log:L=>L,exp:Math.log,abexp:Math.log,pow:Math.log,inv:L=>L}[t],k=n.map(L=>{const A=v(L.x),D=b(L.y);return(!Number.isFinite(A)||!Number.isFinite(D))&&He("math"),{X:A,Y:D,f:L.f}}),w=L=>k.reduce((A,D)=>A+L(D)*D.f,0);if(t==="quad"){const L=[[o,w(D=>D.X),w(D=>D.X**2),w(D=>D.Y)],[w(D=>D.X),w(D=>D.X**2),w(D=>D.X**3),w(D=>D.X*D.Y)],[w(D=>D.X**2),w(D=>D.X**3),w(D=>D.X**4),w(D=>D.X**2*D.Y)]].map(D=>D.map(Rt)),A=uH(L);return Array.isArray(A)||He("math"),[c.a,c.b,c.c]=A.map(D=>D.v),c}const x=w(L=>L.X)/o,S=w(L=>L.Y)/o,_=w(L=>L.X*L.X)-o*x*x,T=w(L=>L.Y*L.Y)-o*S*S,C=w(L=>L.X*L.Y)-o*x*S;_===0&&He("math");let P=C/_,j=S-P*x;return(t==="exp"||t==="pow")&&(j=Math.exp(j)),t==="abexp"&&(j=Math.exp(j),P=Math.exp(P)),c.a=j,c.b=P,c.r=T===0?NaN:C/Math.sqrt(_*T),c}function Hte(e,t,n,o){const{a:i,b:s,c:r}=e;if(n==="ŷ"){switch(t){case"lin":return i+s*o;case"quad":return i+s*o+r*o*o;case"log":return o<=0&&He("math"),i+s*Math.log(o);case"exp":return i*Math.exp(s*o);case"abexp":return i*s**o;case"pow":return i*o**s;case"inv":return o===0&&He("math"),i+s/o}He("syntax")}if(t==="quad"){const a=s*s-4*r*(i-o);(a<0||r===0)&&He("math");const l=Math.sqrt(a);return n==="x̂1"?(-s+l)/(2*r):(-s-l)/(2*r)}switch(n!=="x̂"&&He("syntax"),t){case"lin":return(o-i)/s;case"log":return Math.exp((o-i)/s);case"exp":return Math.log(o/i)/s;case"abexp":return Math.log(o/i)/Math.log(s);case"pow":return(o/i)**(1/s);case"inv":return s/(o-i)}return He("syntax")}function FS(e){const t=Math.abs(e);let n;if(t<.5){const i=e*e,s=[3.1611237438705655,113.86415415105016,377.485237685302,3209.3775891384694,.18577770618460315],r=[23.601290952344122,244.02463793444417,1282.6165260773723,2844.236833439171];let a=s[4]*i,l=i;for(let c=0;c<3;c++)a=(a+s[c])*i,l=(l+r[c])*i;return 1-e*(a+s[3])/(l+r[3])}if(t<4){const i=[.5641884969886701,8.883149794388377,66.11919063714163,298.6351381974,881.95222124176,1712.0476126340707,2051.0783778260716,1230.339354797997,21531153547440383e-24],s=[15.744926110709835,117.6939508913125,537.1811018620099,1621.3895745666903,3290.7992357334597,4362.619090143247,3439.3676741437216,1230.3393548037495];let r=i[8]*t,a=t;for(let l=0;l<7;l++)r=(r+i[l])*t,a=(a+s[l])*t;n=(r+i[7])/(a+s[7])}else{const i=[.30532663496123236,.36034489994980445,.12578172611122926,.016083785148742275,.0006587491615298378,.016315387137302097],s=[2.568520192289822,1.8729528499234604,.5279051029514285,.06051834131244132,.0023352049762686918],r=1/(t*t);let a=i[5]*r,l=r;for(let c=0;c<4;c++)a=(a+i[c])*r,l=(l+s[c])*r;n=r*(a+i[4])/(l+s[4]),n=(.5641895835477563-n)/t}const o=Math.floor(t*16)/16;return n*=Math.exp(-o*o)*Math.exp(-(t-o)*(t+o)),e<0?2-n:n}const zte=(e,t,n)=>(t<=0&&He("math"),Math.exp(-(((e-n)/t)**2)/2)/(t*Math.sqrt(2*Math.PI))),RS=e=>FS(-e/Math.SQRT2)/2;function qte(e,t,n,o){n<=0&&He("math");const i=(e-o)/n,s=(t-o)/n;return i>0?FS(i/Math.SQRT2)/2-FS(s/Math.SQRT2)/2:RS(s)-RS(i)}function Kte(e,t,n){(t<=0||e<=0||e>=1)&&He("math");const o=[-39.69683028665376,220.9460984245205,-275.9285104469687,138.357751867269,-30.66479806614716,2.506628277459239],i=[-54.47609879822406,161.5858368580409,-155.6989798598866,66.80131188771972,-13.28068155288572],s=[-.007784894002430293,-.3223964580411365,-2.400758277161838,-2.549732539343734,4.374664141464968,2.938163982698783],r=[.007784695709041462,.3224671290700398,2.445134137142996,3.754408661907416],a=e;let l;if(a<.02425){const c=Math.sqrt(-2*Math.log(a));l=(((((s[0]*c+s[1])*c+s[2])*c+s[3])*c+s[4])*c+s[5])/((((r[0]*c+r[1])*c+r[2])*c+r[3])*c+1)}else if(a>1-.02425){const c=Math.sqrt(-2*Math.log(1-a));l=-(((((s[0]*c+s[1])*c+s[2])*c+s[3])*c+s[4])*c+s[5])/((((r[0]*c+r[1])*c+r[2])*c+r[3])*c+1)}else{const c=a-.5,u=c*c;l=(((((o[0]*u+o[1])*u+o[2])*u+o[3])*u+o[4])*u+o[5])*c/(((((i[0]*u+i[1])*u+i[2])*u+i[3])*u+i[4])*u+1)}for(let c=0;c<3;c++)l-=(RS(l)-a)/(Math.exp(-l*l/2)/Math.sqrt(2*Math.PI));return n+t*l}function U4(e){const t=[76.18009172947146,-86.50532032941678,24.01409824083091,-1.231739572450155,.001208650973866179,-5395239384953e-18];let n=e;const o=e+5.5-(e+.5)*Math.log(e+5.5);let i=1.000000000190015;for(const s of t)i+=s/++n;return-o+Math.log(2.5066282746310007*i/e)}const Wte=(e,t)=>U4(e+1)-U4(t+1)-U4(e-t+1);function gH(e,t=1e10){(!Number.isInteger(e)||e<0||e>t)&&He("math")}function yH(e,t,n){if(gH(t,1e5),(n<0||n>1)&&He("math"),!Number.isInteger(e)||e<0||e>t)return 0;if(n===0)return e===0?1:0;if(n===1)return e===t?1:0;if(t<=60){let o=1;for(let i=1;i<=e;i++)o=o*(t-e+i)/i;return o*n**e*(1-n)**(t-e)}return Math.exp(Wte(t,e)+e*Math.log(n)+(t-e)*Math.log(1-n))}function Vte(e,t,n){if(gH(t,1e5),e<0)return 0;let o=0;for(let i=0;i<=Math.min(t,Math.floor(e));i++)o+=yH(i,t,n);return Math.min(1,o)}function bH(e,t){if(t<=0&&He("math"),!Number.isInteger(e)||e<0)return 0;if(e<170){let n=1;for(let o=2;o<=e;o++)n*=o;return Math.exp(-t)*t**e/n}return Math.exp(-t+e*Math.log(t)-U4(e+1))}function Gte(e,t){if(e<0)return 0;e>1e5&&He("math");let n=0;for(let o=0;o<=Math.floor(e);o++)n+=bH(o,t);return Math.min(1,n)}const nj=new Set(["sin(","cos(","tan(","sin⁻¹(","cos⁻¹(","tan⁻¹(","sinh(","cosh(","tanh(","sinh⁻¹(","cosh⁻¹(","tanh⁻¹(","log(","ln(","Pol(","Rec(","GCD(","LCM(","Int(","Intg(","RanInt#(","Rnd(","Abs(","Arg(","Conjg(","ReP(","ImP(","det(","Trn(","Identity(","UnitV(","Angle(","Not(","Neg(","√(","∛("]),Ute=new Set(["²","³","⁻¹","!","%","deg","rad","gra","dms","→pol","→rect","s:x̂","s:ŷ","s:x̂1","s:x̂2"]),Xte=e=>Ute.has(e)||e.startsWith("e:")||e.startsWith("v:"),oj=/^([A-FMxyz]|Ans|PreAns|π|e|i|Ran#|Mat[A-D]|MatAns|Vct[A-D]|VctAns|s:.+|c:\d+)$/,R3=/^[0-9.]$|^h[A-F]$/,Yte=new Set(["=","≠","<",">","≤","≥"]);class Zte{constructor(t){xe(this,"i",0);xe(this,"items");this.items=t}peek(){return this.items[this.i]}peekT(){const t=this.items[this.i];return t&&t.k==="t"?t.t:void 0}next(){return this.items[this.i++]}done(){return this.i>=this.items.length}relation(){const t=this.logicOr(),n=this.peekT();return n&&Yte.has(n)?(this.next(),{k:"rel",op:n,a:t,b:this.logicOr()}):t}logicOr(){let t=this.logicAnd();for(let n=this.peekT();n==="or"||n==="xor"||n==="xnor";n=this.peekT())this.next(),t={k:"bin",op:n,a:t,b:this.logicAnd()};return t}logicAnd(){let t=this.additive();for(;this.peekT()==="and";)this.next(),t={k:"bin",op:"and",a:t,b:this.additive()};return t}additive(){let t=this.mult();for(let n=this.peekT();n==="+"||n==="−";n=this.peekT())this.next(),t={k:"bin",op:n,a:t,b:this.mult()};return t}mult(){let t=this.dotp();for(let n=this.peekT();n==="×"||n==="÷"||n==="÷R";n=this.peekT())this.next(),t={k:"bin",op:n,a:t,b:this.dotp()};return t}dotp(){let t=this.perm();for(;this.peekT()==="dot";)this.next(),t={k:"bin",op:"dot",a:t,b:this.perm()};return t}perm(){let t=this.implicit();for(let n=this.peekT();n==="nPr"||n==="nCr"||n==="∠";n=this.peekT())this.next(),t={k:"bin",op:n,a:t,b:this.implicit()};return t}startsOperand(){const t=this.peek();if(!t)return!1;if(yu(t))return t.k!=="pow"&&t.k!=="e10"&&t.k!=="rec";const n=t.t;return R3.test(n)||oj.test(n)||n==="("||nj.has(n)}implicit(){let t=this.prefix();for(;this.startsOperand();)t={k:"bin",op:"imul",a:t,b:this.prefix()};return t}prefix(){const t=this.peekT();return t==="neg"||t==="−"?(this.next(),{k:"un",op:"neg",a:this.prefix()}):t==="+"?(this.next(),this.prefix()):t&&t.startsWith("p:")?(this.next(),{k:"un",op:t,a:this.prefix()}):this.power()}power(){let t=this.primary();for(;;){const n=this.peek();if(yu(n)&&n.k==="pow"){this.next(),t={k:"bin",op:"^",a:t,b:Br(n.s[0])};continue}const o=this.peekT();if(o&&Xte(o)){this.next(),t={k:"post",op:o,a:t};continue}return t}}args(){const t=[];if(this.peekT()===")")return this.next(),t;for(;;){t.push(this.relation());const n=this.peekT();if(n===","){this.next();continue}return n===")"?this.next():this.done()||He("syntax"),t}}number(){let t="";for(let s=this.peekT();s&&R3.test(s);s=this.peekT())t+=s.length===2?s[1]:s,this.next();(t.match(/\./g)??[]).length>1&&He("syntax");const n={k:"lit",s:t},o=this.peek();if(yu(o)&&o.k==="rec"){this.next();const s=o.s[0];(!s.length||!s.every(r=>Ns(r)&&/^[0-9]$/.test(r.t)))&&He("syntax"),n.rec=s.map(r=>r.t).join("")}const i=this.peek();return yu(i)&&i.k==="e10"&&(this.next(),n.e10=Br(i.s[0])),n}primary(){const t=this.next();if(t||He("syntax"),yu(t)){const o=t.s.map(Br);switch(t.k){case"frac":return{k:"bin",op:"frac",a:o[0],b:o[1]};case"mixed":return{k:"call",f:"mixed",a:o};case"sqrt":return{k:"call",f:"√(",a:o};case"root":return{k:"call",f:"root",a:o};case"log":return{k:"call",f:"logab",a:o};case"abs":return{k:"call",f:"Abs(",a:o};case"int":case"sum":case"prod":return{k:"calc",f:t.k,e:o[0],a:o[1],b:o[2]};case"diff":return{k:"calc",f:"diff",e:o[0],a:o[1]};case"e10":return{k:"lit",s:"1",e10:o[0]};default:He("syntax")}}const n=t.t;if(R3.test(n)){this.i--;const o=this.number();if(this.peekT()==="dms"){this.next();const i=[];for(let s=0;s<2&&this.peekT()&&R3.test(this.peekT());s++){const r=this.i,a=this.number();if(this.peekT()!=="dms"){this.i=r;break}this.next(),i.push(a)}return{...o,dms:i}}return o}if(n==="("){const o=this.relation();return this.peekT()===")"?this.next():this.done()||He("syntax"),o}return nj.has(n)?{k:"call",f:n,a:this.args()}:oj.test(n)?{k:"sym",n}:He("syntax")}}function Br(e){e.length||He("syntax");const t=new Zte(e),n=t.relation();return t.done()||He("syntax"),n}function Jte(e){const t=[[]];for(const n of e)Ns(n,":")?t.push([]):t[t.length-1].push(n);return t.map(Br)}const ij=["calc","cmplx","base","matrix","vector","stat","dist","table","eq","ineq","verify","ratio","round"],Qte={calc:"@modeCalc",cmplx:"@modeComplex",base:"@modeBase",matrix:"@modeMatrix",vector:"@modeVector",stat:"@modeStat",dist:"@modeDist",table:"@modeTable",eq:"@modeEquation",ineq:"@modeInequality",verify:"@modeVerify",ratio:"@modeRatio",round:"@modeRound"},wM={1:0,2:1,3:2,4:3,5:4,6:5,7:6,8:7,9:8,neg:9,dms:10,inv:11,sin:12};class An{constructor(t,n,o=!1){xe(this,"sel",0);xe(this,"title");xe(this,"items");xe(this,"icons");this.items=t,this.title=n,this.icons=o}view(){const t=this.items.some(n=>n.key)?this.items.map(n=>n.key??""):void 0;return{k:"menu",title:this.title,items:this.items.map(n=>n.label),sel:this.sel,icons:this.icons,numbered:!0,...t?{keys:t}:{}}}more(){if(this.icons){const t=Math.ceil(this.items.length/4),n=Math.floor(this.sel/4);return{up:n>0,down:n<t-1}}return{up:this.sel>0,down:this.sel<this.items.length-1}}key(t,n){const o=this.icons?4:1,i=this.items.length;if(this.items.some(s=>s.key)){const s=this.items.findIndex(r=>r.key===n);if(s>=0)return this.pick(t,s)}else if(n in wM&&wM[n]<i)return this.pick(t,wM[n]);switch(n){case"up":if(this.icons){let s=this.sel-o;if(s<0){const r=this.sel%o;s=Math.floor((i-1-r)/o)*o+r}this.sel=s}else this.sel=(this.sel-1+i)%i;return;case"down":if(this.icons){const s=this.sel+o;this.sel=s<i?s:this.sel%o}else this.sel=(this.sel+1)%i;return;case"left":this.icons&&(this.sel=(this.sel-1+i)%i);return;case"right":this.icons&&(this.sel=(this.sel+1)%i);return;case"=":return this.pick(t,this.sel);case"ac":case"optn":case"on":t.pop();return}}pick(t,n){t.pop(),this.items[n].act(t)}tap(t,n){n===this.sel||!this.icons?this.pick(t,n):this.sel=n}}class Ca{constructor(t){xe(this,"lines");this.lines=t}view(){return{k:"message",lines:this.lines}}key(t){t.pop()}}const ad={neg:"A",dms:"B",inv:"C",sin:"D",cos:"E",tan:"F","(":"x",x:"x",")":"y",sd:"z","m+":"M"};function Mm(e,t,n){const o=l=>hg(t,l),i=l=>Tee(t,l,e.insertMode);if(e.mode==="base"){const l={neg:"hA",dms:"hB",inv:"hC",sin:"hD",cos:"hE",tan:"hF"};return n in l?(o(l[n]),!0):/^[0-9]$/.test(n)||["+","−","×","÷","(",")","ans","A-ans"].includes(n)?(o(n==="ans"?"Ans":n==="A-ans"?"PreAns":n),!0):n.startsWith("A-")&&ad[n.slice(2)]?(o(ad[n.slice(2)]),!0):!1}if(/^[0-9]$/.test(n)||n===".")return o(n),!0;const r=e.setup.io==="LL"||e.setup.io==="LD",a={"+":"+","−":"−","×":"×","÷":"÷","(":"(",")":")",neg:"neg",sq:"²","S-sq":"³",inv:"⁻¹","S-inv":"!",sin:"sin(",cos:"cos(",tan:"tan(","S-sin":"sin⁻¹(","S-cos":"cos⁻¹(","S-tan":"tan⁻¹(",ln:"ln(","S-neg":"log(","A-frac":"÷R",x:"x","A-int":":","A-calc":"=","S-×":"nPr","A-×":"GCD(","S-÷":"nCr","A-÷":"LCM(","S-+":"Pol(","A-+":"Int(","S-−":"Rec(","A-−":"Intg(","S-0":"Rnd(","S-.":"Ran#","A-.":"RanInt#(","S-exp":"π","A-exp":"e",ans:"Ans","S-ans":"%","A-ans":"PreAns","S-)":",",dms:"dms"};if(n==="S-(")return r?o("Abs("):i("abs"),!0;if(n in a)return n==="S-."?(o("Ran#"),!0):(o(a[n]),!0);if(n.startsWith("A-")&&n!=="A-x"&&ad[n.slice(2)])return n==="A-eng"?!1:(o(ad[n.slice(2)]),!0);switch(n){case"frac":return i("frac"),!0;case"S-frac":return i("mixed"),!0;case"sqrt":return r?o("√("):i("sqrt"),!0;case"S-sqrt":return r?o("∛("):(i("root"),xc(t.root,t.cur.path).push(Bt("3")),NS(t),NS(t)),!0;case"A-sqrt":return i("rec"),!0;case"pow":return i("pow"),!0;case"S-pow":return i("root"),!0;case"log":return r?o("log("):i("log"),!0;case"S-log":return o("1"),o("0"),i("pow"),!0;case"S-ln":return o("e"),i("pow"),!0;case"exp":return i("e10"),!0;case"int":return i("int"),!0;case"S-int":return i("diff"),!0;case"S-x":return i("sum"),!0;case"A-x":return i("prod"),!0;case"A-eng":return e.mode!=="cmplx"?!1:(o("i"),!0);case"S-eng":return e.mode!=="cmplx"?!1:(o("∠"),!0)}return!1}function pw(e,t,n){switch(n){case"left":return QR(t),!0;case"right":return NS(t),!0;case"up":return KE(t,-1);case"down":return KE(t,1);case"del":return _ee(t),!0;case"S-del":return e.insertMode=!e.insertMode,!0}return!1}function ene(e,t,n,o){return t.k==="multi"?t.vals.map((i,s)=>({label:s===0&&t.labels[0]==="Q"?void 0:`${t.labels[s]}=`,value:e.show(i,n,o),right:!0})):t.k==="num"?[{value:e.show(t,n,o),right:!0}]:[{value:[Bt(t.k==="mat"?"MatAns":"VctAns")],right:!0}]}function tne(e){const t=[];e<0n&&t.push(Bt("neg"));let n=e<0n?-e:e;const o=(i,s)=>{t.length&&!(t.length===1&&t[0].k==="t"&&t[0].t==="neg")&&t.push(Bt("×")),t.push(...[...String(i)].map(Bt)),s>1&&t.push(ul("pow",[[...String(s)].map(Bt)]))};for(let i=2n;i*i<=n&&i<1000n;i+=i===2n?1n:2n){let s=0;for(;n%i===0n;)n/=i,s++;s&&o(i,s)}return n>1n&&(n<1000000n?o(n,1):(t.length&&t.push(Bt("×")),t.push(Bt("("),...[...String(n)].map(Bt),Bt(")")))),t}class pm{constructor(t){xe(this,"ed",ug());xe(this,"shown");xe(this,"editing",!0);xe(this,"stoPending",!1);xe(this,"history",[]);xe(this,"at",-1);xe(this,"head");xe(this,"undo",[]);xe(this,"pending",[]);this.head=t}view(t){const n=this.shown;if(n!=null&&n.error)return{k:"expr",head:this.head,input:n.input,error:n.error};if(n&&!this.editing){const o=n.lines??(n.fact?[{value:n.fact,right:!0}]:n.value?ene(t,n.value,n.dms?{k:"dms"}:n.form,n.polar):[]);return{k:"expr",head:this.head,input:n.input,lines:o}}return{k:"expr",head:this.head,input:this.ed.root,cursor:this.ed.cur,insert:t.insertMode}}more(){return{up:!this.editing&&this.at!==0&&this.history.length>0,down:!this.editing&&this.at>=0&&this.at<this.history.length-1}}remember(){this.undo.push(xee(this.ed)),this.undo.length>30&&this.undo.shift()}startNew(t,n){var o;this.ed=ug(),n&&((o=this.shown)!=null&&o.value)&&hg(this.ed,"Ans"),this.editing=!0,this.shown=void 0,this.at=-1,t.insertMode=!1}key(t,n){var o,i;if((o=this.shown)!=null&&o.error){n==="ac"||n==="on"?this.startNew(t,!1):(n==="left"||n==="right")&&(this.shown=void 0,this.editing=!0);return}if(this.stoPending){this.stoPending=!1;const s=ad[n.replace(/^A-/,"")];s&&this.store(t,s);return}switch(n){case"ac":case"on":this.remember(),this.startNew(t,!1),this.pending=[];return;case"=":return this.pending.length&&!this.editing?this.nextStatement(t):this.run(t,{k:"auto"});case"S-=":return this.run(t,{k:"dec"});case"A-del":{const s=this.undo.pop();s&&(this.ed=s,this.editing=!0,this.shown=void 0);return}case"sto":this.stoPending=!0,t.flash="sto";return;case"S-sto":t.push(one(this));return;case"calc":return this.calcKey(t);case"S-calc":return this.solveKey(t);case"optn":t.push(t.optnMenu(this));return;case"S-7":t.push(ine(this));return;case"S-8":t.push(sne(this));return;case"m+":case"S-m+":return this.memoryAdd(t,n==="m+"?1:-1)}if(!(!this.editing&&((i=this.shown)!=null&&i.value)&&this.resultKey(t,n))){if(!this.editing){if(n==="up"||n==="down")return this.scroll(n==="up"?-1:1);if(n==="left"||n==="right"){this.editing=!0,this.shown=void 0,n==="right"?this.ed.cur={path:[],pos:0}:i5(this.ed);return}n==="del"&&(this.editing=!0,this.shown=void 0,i5(this.ed));const s=["+","−","×","÷","sq","S-sq","inv","S-inv","pow","A-frac","S-×","S-÷","S-ans"].includes(n)||n==="frac"&&t.setup.io[0]==="L";(s||nne(t,n))&&(this.remember(),this.startNew(t,s))}if(this.editing&&Qy(this.ed)&&this.history.length&&(n==="left"||n==="right"||n==="up")){const s=this.history[this.history.length-1];n==="up"?(this.at=this.history.length-1,this.shown={...s},this.ed={root:Nr(s.input),cur:{path:[],pos:s.input.length}},this.editing=!1):this.ed={root:Nr(s.input),cur:{path:[],pos:n==="left"?s.input.length:0}};return}if(!pw(t,this.ed,n)){if(this.remember(),Mm(t,this.ed,n)){t.insertMode&&["frac","sqrt","S-sqrt","pow","S-pow","log","S-(","int","S-int","S-x","A-x"].includes(n)&&(t.insertMode=!1);return}this.undo.pop()}}}resultKey(t,n){const o=this.shown,i=o.value;if(i.k!=="num"||t.mode==="base")return!1;const s=i;switch(n){case"sd":return o.form=z7(t,s,o.form),o.dms=!1,o.fact=void 0,!0;case"S-sd":return o.form=o.form.k==="other"?{k:"auto"}:{k:"other"},!0;case"eng":case"S-eng":{if(n==="S-eng"&&t.mode==="cmplx")return!1;const r=o.form.k==="dec"&&o.form.eng!==void 0?o.form.eng:0,a=o.form.k==="dec"&&o.form.eng!==void 0;return o.form={k:"dec",eng:a?r+(n==="eng"?-1:1):0},!0}case"dms":return On(s.im)?(o.dms=!o.dms,!0):!1;case"S-dms":{const r=E7(s.re);return r===void 0||!ka(s.re)||r===0n||(r<0n?-r:r)>=10n**10n?(this.shown={...o,error:"math"},!0):(o.fact=tne(r),!0)}}return!1}scroll(t){if(!this.history.length)return;let n=this.at<0?this.history.length-1:this.at;n=Math.max(0,Math.min(this.history.length-1,n+t)),this.at=n;const o=this.history[n];this.shown={...o},this.ed={root:Nr(o.input),cur:{path:[],pos:o.input.length}}}run(t,n){if(Qy(this.ed))return;const o=Nr(this.ed.root);try{const i=Jte(o);this.pending=i.slice(1);const s=t.compute(i[0]);this.showValue(t,o,s,n)}catch(i){this.fail(o,i)}}nextStatement(t){const n=this.pending.shift(),o=this.shown.input;try{this.showValue(t,o,t.compute(n),{k:"auto"})}catch(i){this.fail(o,i)}}fail(t,n){if(!(n instanceof hr))throw n;this.shown={input:t,form:{k:"auto"},error:n.code},this.editing=!1}showValue(t,n,o,i){if(o.k==="mat"||o.k==="vec"){t.setAns(o),this.shown={input:n,value:o,form:i},this.editing=!1,this.history.push(this.shown),t.push(cne(o,o.k==="mat"?"MatAns":"VctAns"));return}t.setAns(o);const s=n[n.length-1],r=Ns(s)?s.t==="→pol"?!0:s.t==="→rect"?!1:void 0:void 0;this.shown={input:n,value:o,form:i,polar:r},this.editing=!1,this.history.push(this.shown),this.history.length>40&&this.history.shift(),this.at=-1}store(t,n){var s;let o;const i=this.editing||!this.shown?Nr(this.ed.root):this.shown.input;try{o=this.editing||!((s=this.shown)!=null&&s.value)?t.compute(Br(i)):this.shown.value,Qy(this.ed)&&!this.shown&&(o=t.ans);const r=Ps(o);t.mode!=="cmplx"&&!On(r.im)&&He("math"),t.vars[n]=r,t.setAns(r),this.shown={input:[...i,Bt("→"),Bt(n)],value:r,form:{k:"auto"}},this.editing=!1}catch(r){this.fail(i,r)}}memoryAdd(t,n){const o=this.editing||!this.shown?Nr(this.ed.root):this.shown.input;try{const i=Ps(this.editing?t.compute(Br(o)):this.shown.value),s=n>0?i:{...i,re:Ho(i.re),im:Ho(i.im)},r=t.vars.M??Ot(hn);t.vars.M={k:"num",re:Un(r.re,s.re),im:Un(r.im,s.im)},t.setAns(i),this.shown={input:[...o,Bt(n>0?"M+":"M−")],value:i,form:{k:"auto"}},this.editing=!1}catch(i){this.fail(o,i)}}calcKey(t){const n=Nr(this.ed.root);if(!n.length)return;const o=sj(n);if(!o.length)return this.run(t,{k:"auto"});t.push(new rj(t,o,"@calcTitle",i=>{i.pop(),this.ed={root:n,cur:{path:[],pos:n.length}},this.run(i,{k:"auto"})}))}solveKey(t){if(t.mode!=="calc")return;const n=Nr(this.ed.root);if(!n.length)return;const o=sj(n).filter(i=>i!=="x");o.push("x"),t.push(new rj(t,o,"@solveTitle",i=>{i.pop();try{const s=n.findIndex(g=>Ns(g)&&g.t==="="),r=Br(s<0?n:n.slice(0,s)),a=s<0?void 0:Br(n.slice(s+1)),l=i.ctx(),c=g=>{l.vars.x=Ot(Rt(g));const v=_n(Vi(r,l)).v;return a?v-_n(Vi(a,l)).v:v},u=(i.vars.x??Ot(hn)).re.v,h=Xee(c,u,Date.now()+8e3),d=c(h),f=hl(Rt(h));i.vars.x=Ot(f),i.setAns(Ot(f)),this.shown={input:n,value:Ot(f),form:{k:"auto"},lines:[{label:"x=",value:i.show(Ot(f),{k:"auto"}),right:!0},{label:"L−R=",value:i.show(Ot(Rt(Math.abs(d)<1e-10*Math.max(1,Math.abs(h))?0:d)),{k:"dec"}),right:!0}]},this.editing=!1}catch(s){this.fail(n,s)}}))}}function nne(e,t){const n=ug(),o=e.insertMode;e.insertMode=!1;const i=Mm(e,n,t);return e.insertMode=o,i}function sj(e){const t=[],n=o=>{for(const i of o)i.k==="t"?/^[A-FMxyz]$/.test(i.t)&&!t.includes(i.t)&&t.push(i.t):["int","diff","sum","prod"].includes(i.k)?i.s.slice(1).forEach(n):i.s.forEach(n)};return n(e),t}class mw{constructor(t,n,o){xe(this,"sel",0);xe(this,"ed");xe(this,"title");xe(this,"fields");xe(this,"done");this.fields=t,this.title=n,this.done=o}view(t){return{k:"form",title:this.title,rows:this.fields.map(n=>({label:n.label,value:n.show?n.show(t):t.show(Ot(n.get()),{k:"auto"})})),sel:this.sel,edit:this.ed?{input:this.ed.root,cursor:this.ed.cur}:void 0}}more(){return{up:this.sel>0,down:this.sel<this.fields.length-1}}tap(t,n){if(this.ed){this.key(t,"=");this.sel=n;return}if(n===this.sel&&this.fields[n]&&this.fields[n].pick){this.fields[n].pick(t);return}this.sel=n}key(t,n){if(this.ed){if(n==="="||n==="up"||n==="down"){try{Qy(this.ed)||this.fields[this.sel].set(_n(t.compute(Br(this.ed.root)))),this.ed=void 0,n==="up"?this.sel=Math.max(0,this.sel-1):this.sel=Math.min(this.fields.length-1,this.sel+1)}catch(i){if(!(i instanceof hr))throw i;t.push(new Ca([`@err_${i.code}`]))}return}if(n==="ac"){this.ed=void 0;return}if(pw(t,this.ed,n))return;Mm(t,this.ed,n);return}const f=this.fields[this.sel];switch(n){case"up":this.sel=(this.sel-1+this.fields.length)%this.fields.length;return;case"down":this.sel=(this.sel+1)%this.fields.length;return;case"left":if(f&&f.step){f.step(-1,t);return}return;case"right":if(f&&f.step){f.step(1,t);return}return;case"optn":if(f&&f.pick){f.pick(t);return}return;case"=":this.done(t);return;case"ac":case"on":t.pop();return}const o=ug();Mm(t,o,n)&&(this.ed=o)}}class rj extends mw{constructor(t,n,o,i){super(n.map(s=>({label:`${s}=`,get:()=>(t.vars[s]??Ot(hn)).re,set:r=>t.vars[s]=Ot(r)})),o,i)}}function one(e){const t=["A","B","C","D","E","F","M","x","y","z"];return new class{constructor(){xe(this,"sel",0)}view(n){return{k:"list",title:"@recall",lines:t.map(o=>({label:`${o}=`,value:n.show(n.vars[o]??Ot(hn),{k:"auto"}),right:!0})),sel:this.sel}}key(n,o){const i=ad[o.replace(/^A-/,"")];if(i){n.pop(),e.editing||e.startNew(n,!1),hg(e.ed,i);return}o==="up"?this.sel=(this.sel+t.length-1)%t.length:o==="down"?this.sel=(this.sel+1)%t.length:o==="="?(n.pop(),e.editing||e.startNew(n,!1),hg(e.ed,t[this.sel])):(o==="ac"||o==="S-sto"||o==="on")&&n.pop()}}}function fw(e,t,...n){e.editing||e.startNew(t,!1);for(const o of n)hg(e.ed,o)}function H7(e,t,n){e.editing||e.startNew(t,!0),hg(e.ed,n)}function ine(e){let t=0;return new An(YR.map(n=>{const o=t;return t+=n.list.length,{label:`@const_${n.id}`,act:i=>i.push(new An(n.list.map((s,r)=>({label:s.sym,act:a=>fw(e,a,`c:${o+r+1}`)})),`@const_${n.id}`))}}),"@constTitle")}function sne(e){let t=0;return new An($2.map(n=>{const o=t;return t+=n.list.length,{label:`@conv_${n.id}`,act:i=>i.push(new An(n.list.map((s,r)=>({label:`${s.from}▸${s.to}`,act:a=>H7(e,a,`v:${o+r+1}`)})),`@conv_${n.id}`))}}),"@convTitle")}class fl{constructor(t){xe(this,"r",0);xe(this,"c",0);xe(this,"ed");xe(this,"form");xe(this,"spec");this.spec=t,this.form=this.home()}home(){return this.spec.decimal?{k:"dec"}:{k:"auto"}}view(t){const n=this.spec,o=Math.min(n.rows()+(n.grow&&n.rows()<n.grow?1:0),n.grow??n.rows()),i=[];for(let r=0;r<o;r++)i.push(n.cols.map((a,l)=>{const c=n.get(r,l);return c?n.decimal?t.showDecimal(c):t.showShort(c):[]}));const s=n.get(this.r,this.c);return{k:"grid",title:n.title,cols:n.cols,rows:i,sel:[this.r,this.c],numbered:n.numbered,foot:s?t.show(Ot(s),this.form):[],edit:this.ed?{input:this.ed.root,cursor:this.ed.cur}:void 0}}more(){return{up:this.r>0,down:this.r<this.spec.rows()-1}}tap(t,n){this.ed||(this.r=Math.min(Math.floor(n/this.spec.cols.length),this.maxRow()),this.c=n%this.spec.cols.length,this.form=this.home())}maxRow(){const t=this.spec;return Math.min(t.grow?t.rows():t.rows()-1,(t.grow??t.rows())-1)}key(t,n){var s,r;const o=this.spec;if(this.ed){if(n==="="){try{const a=_n(t.compute(Br(this.ed.root)));o.set(this.r,this.c,a),this.ed=void 0,this.c+1<o.cols.length&&!o.grow?this.c++:o.grow?this.r=Math.min(this.r+1,this.maxRow()):(this.c=0,this.r=Math.min(this.r+1,this.maxRow()),this.r===this.maxRow()&&this.c===0&&this.r===o.rows()-1&&o.cols.length===1&&(this.r=this.maxRow()))}catch(a){if(!(a instanceof hr))throw a;t.push(new Ca([`@err_${a.code}`]))}return}if(n==="ac"){this.ed=void 0;return}if(pw(t,this.ed,n))return;Mm(t,this.ed,n);return}switch(["up","down","left","right"].includes(n)&&(this.form=this.home()),n){case"sd":{const a=o.get(this.r,this.c);a&&t.mode!=="base"&&(this.form=z7(t,Ot(a),this.form));return}case"up":this.r=Math.max(0,this.r-1);return;case"down":this.r=Math.min(this.maxRow(),this.r+1);return;case"left":this.c=Math.max(0,this.c-1);return;case"right":this.c=Math.min(o.cols.length-1,this.c+1);return;case"del":o.grow&&!o.readOnly&&this.r<o.rows()&&(o.set(this.r,-1,void 0),this.r=Math.min(this.r,this.maxRow()));return;case"=":(s=o.onEquals)==null||s.call(o,t);return;case"ac":case"on":o.onAc?o.onAc(t):t.pop();return;case"optn":{const a=(r=o.optn)==null?void 0:r.call(o,t);a&&t.push(a);return}}if(o.readOnly)return;const i=ug();Mm(t,i,n)&&(this.ed=i)}}class rne{constructor(t,n,o){xe(this,"sel",0);xe(this,"title");xe(this,"lines");xe(this,"onEquals");xe(this,"sto",!1);xe(this,"sdAlt",[]);this.lines=t,this.title=n,this.onEquals=o}view(){return{k:"list",title:this.title,lines:this.lines,sel:this.sel}}more(){return{up:this.sel>0,down:this.sel<this.lines.length-1}}tap(t,n){this.sel=n}key(t,n){const cur=this.lines[this.sel];if(vH(t,this,cur,n))return;if(n==="sd"&&cur&&cur.num&&t.mode!=="base"){if(!cur._origVal)cur._origVal=cur.value;if(this.sdAlt[this.sel]){cur.value=cur._origVal;this.sdAlt[this.sel]=!1}else{const alt=t.show(cur.num,{k:"exact"});if(JSON.stringify(alt)!==JSON.stringify(cur.value)){cur.value=alt;this.sdAlt[this.sel]=!0}}return}n==="up"?this.sel=Math.max(0,this.sel-1):n==="down"?this.sel=Math.min(this.lines.length-1,this.sel+1):n==="="&&this.onEquals?this.onEquals(t):(n==="ac"||n==="on"||n==="=")&&t.pop()}}function vH(e,t,n,o){if(o==="sto")return n!=null&&n.num&&(t.sto=!0,e.flash="sto"),!0;if(!t.sto)return!1;t.sto=!1;const i=ad[o.replace(/^A-/,"")];return i&&(n!=null&&n.num)&&(e.vars[i]=n.num,e.changed()),!0}function z7(e,t,n){const o=e.setup.io==="MM"||e.setup.io==="LL",i=o?e.setup.recur?["auto","recur","dec"]:["auto","dec"]:e.setup.recur?["auto","exact","recur"]:["auto","exact"],s=n.k==="other"?o?"auto":"exact":n.k;let r=i.indexOf(s);r<0&&(r=0);for(let a=1;a<=i.length;a++){const l={k:i[(r+a)%i.length]};if(JSON.stringify(e.show(t,l))!==JSON.stringify(e.show(t,n)))return l}return n}class gw{constructor(t,n){xe(this,"i",0);xe(this,"head");xe(this,"pages");xe(this,"sto",!1);xe(this,"forms",[]);this.head=t,this.pages=n}view(){const t=this.pages[this.i];return{k:"expr",head:this.head,input:[],lines:[t]}}more(){return{up:this.i>0,down:this.i<this.pages.length-1}}key(t,n){const o=this.pages[this.i];if(!vH(t,this,o,n))if(n==="sd"&&o.num&&t.mode!=="base"){const i=z7(t,o.num,this.forms[this.i]??{k:"auto"});this.forms[this.i]=i,o.value=t.show(o.num,i)}else n==="="||n==="down"?this.i+1<this.pages.length?this.i++:n==="="&&t.pop():n==="up"?this.i=Math.max(0,this.i-1):(n==="ac"||n==="on")&&t.pop()}}function ane(e,t){return new fl({title:e,cols:t.m[0].map((n,o)=>String(o+1)),numbered:!0,rows:()=>t.m.length,get:(n,o)=>{var i;return(i=t.m[n])==null?void 0:i[o]},set:()=>{},readOnly:!0})}function lne(e,t){return new fl({title:e,cols:t.v.map((n,o)=>String(o+1)),numbered:!1,rows:()=>1,get:(n,o)=>t.v[o],set:()=>{},readOnly:!0})}function q7(e,t){let n=!1;return{view:o=>e.view(o),more:()=>e.more(),tap:(o,i)=>e.tap(o,i),key(o,i){if(!e.ed&&i==="sto"){n=!0,o.flash="sto";return}if(n){n=!1;const s=ad[i.replace(/^A-/,"")];if(!s||!"ABCD".includes(s))return;const r=t();o.pop(),r.k==="mat"?(o.mats[`Mat${s}`]={k:"mat",m:r.m.map(a=>[...a])},o.push(K7(o,`Mat${s}`))):(o.vecs[`Vct${s}`]={k:"vec",v:[...r.v]},o.push(W7(o,`Vct${s}`))),o.changed();return}e.key(o,i)}}}function cne(e,t){return q7(e.k==="mat"?ane(t,e):lne(t,e),()=>e)}function K7(e,t){const n=e.mats[t];return q7(new fl({title:t,cols:n.m[0].map((o,i)=>String(i+1)),numbered:!0,rows:()=>n.m.length,get:(o,i)=>{var s;return(s=n.m[o])==null?void 0:s[i]},set:(o,i,s)=>{s&&i>=0&&(n.m[o][i]=s)},onAc:o=>o.pop()}),()=>n)}function W7(e,t){const n=e.vecs[t];return q7(new fl({title:t,cols:n.v.map((o,i)=>String(i+1)),numbered:!1,rows:()=>1,get:(o,i)=>n.v[i],set:(o,i,s)=>{s&&i>=0&&(n.v[i]=s)}}),()=>n)}const aj=e=>Array.from({length:e},(t,n)=>String(n+1));function lj(e,t){e.push(new An(["MatA","MatB","MatC","MatD"].map(n=>({label:n,act:o=>o.push(new An(aj(4).map(i=>({label:`@rows_${i}`,act:s=>s.push(new An(aj(4).map(r=>({label:`@cols_${r}`,act:a=>{a.mats[n]={k:"mat",m:Array.from({length:Number(i)},()=>Array.from({length:Number(r)},()=>hn))},a.push(K7(a,n))}})),"@colsTitle"))})),"@rowsTitle"))})),"@defineMatrix"))}function cj(e){e.push(new An(["VctA","VctB","VctC","VctD"].map(t=>({label:t,act:n=>n.push(new An(["2","3"].map(o=>({label:`@dim_${o}`,key:o,act:i=>{i.vecs[t]={k:"vec",v:Array.from({length:Number(o)},()=>hn)},i.push(W7(i,t))}})),"@dimTitle"))})),"@defineVector"))}const une=["x","y","z","t"];function hne(e){e.replace(new An([{label:"@simul",act:t=>t.push(new An(["2","3","4"].map(n=>({label:`@unknowns_${n}`,key:n,act:o=>pne(o,Number(n))})),"@unknownsTitle"))},{label:"@polynomial",act:t=>t.push(new An(["2","3","4"].map(n=>({label:`@degree_${n}`,key:n,act:o=>dne(o,Number(n))})),"@degreeTitle"))}],void 0))}const V7=e=>"abcde".slice(0,e+1).split("");function dne(e,t){const n=Array.from({length:t+1},()=>hn);e.push(new fl({title:`@poly_${t}`,cols:V7(t),numbered:!1,rows:()=>1,get:(o,i)=>n[i],set:(o,i,s)=>{s&&i>=0&&(n[i]=s)},onEquals:o=>{try{const i=pH(n,o.setup.eqComplex),s=i.roots.length===1&&t===2?[{label:"x=",value:o.show(i.roots[0],{k:"auto"}),right:!0,num:i.roots[0]}]:i.roots.map((r,a)=>({label:`x${"₁₂₃₄"[a]}=`,value:o.show(r,{k:"auto"}),right:!0,num:r}));i.roots.length||s.push({label:"@noRealRoots",value:[]});for(const r of i.extrema)s.push({label:`@${r.kind}X`,value:o.show(Ot(r.x),{k:"auto"}),right:!0,num:Ot(r.x)}),s.push({label:`@${r.kind}Y`,value:o.show(Ot(r.y),{k:"auto"}),right:!0,num:Ot(r.y)});o.push(new gw(`@poly_${t}`,s))}catch(i){if(!(i instanceof hr))throw i;o.push(new Ca([`@err_${i.code}`]))}}}))}function pne(e,t){const n=Array.from({length:t},()=>Array.from({length:t+1},()=>hn));e.push(new fl({title:`@simul_${t}`,cols:V7(t),numbered:!0,rows:()=>t,get:(o,i)=>{var s;return(s=n[o])==null?void 0:s[i]},set:(o,i,s)=>{s&&i>=0&&(n[o][i]=s)},onEquals:o=>{try{const i=Ite(n);i==="none"?o.push(new Ca(["@noSolution"])):i==="infinite"?o.push(new Ca(["@infiniteSolution"])):o.push(new gw(`@simul_${t}`,i.map((s,r)=>({label:`${une[r]}=`,value:o.show(Ot(s),{k:"auto"}),right:!0,num:Ot(s)}))))}catch(i){if(!(i instanceof hr))throw i;o.push(new Ca([`@err_${i.code}`]))}}}))}function mne(e){e.replace(new An(["2","3","4"].map(t=>({label:`@degree_${t}`,key:t,act:n=>n.push(new An(["≥",">","≤","<"].map(o=>({label:`@ineq_${t}_${o}`,act:i=>fne(i,Number(t),o)})),"@ineqTypeTitle"))})),"@degreeTitle"))}function fne(e,t,n){const o=Array.from({length:t+1},()=>hn);e.push(new fl({title:`@ineq_${t}_${n}`,cols:V7(t),numbered:!1,rows:()=>1,get:(i,s)=>o[s],set:(i,s,r)=>{r&&s>=0&&(o[s]=r)},onEquals:i=>{try{const s=Ote(o,n);if(s==="all"||s==="none")return i.push(new uj([],[{label:s==="all"?"@allReal":"@noSolution",value:[]}]));const r="abcdef";let a=0;const l=[],c=[];s.forEach((u,h)=>{const d=[],f=[];if("eq"in u)d.push(Bt("x"),Bt("="),Bt(r[a++])),f.push(Bt("x"),Bt("="),...i.show(Ot(u.eq),{k:"auto"}));else{if(u.lo){const g=Bt(u.loIn?"≤":"<");d.push(Bt(r[a++]),g),f.push(...i.show(Ot(u.lo),{k:"auto"}),g)}if(d.push(Bt("x")),f.push(Bt("x")),u.hi){const g=Bt(u.hiIn?"≤":"<");d.push(g,Bt(r[a++])),f.push(g,...i.show(Ot(u.hi),{k:"auto"}))}}h&&l.push(Bt(", ")),l.push(...d),h%2===0?c.push({value:f,right:!0}):c[c.length-1].value.push(Bt(", "),...f)}),i.push(new uj(l,c))}catch(s){if(!(s instanceof hr))throw s;i.push(new Ca([`@err_${s.code}`]))}}}))}class uj{constructor(t,n){xe(this,"pattern");xe(this,"lines");this.pattern=t,this.lines=n}view(){return{k:"expr",input:this.pattern,lines:this.lines}}key(t,n){(n==="="||n==="ac"||n==="on")&&t.pop()}}function gne(e){e.replace(new An(["X:D","C:X"].map(t=>({label:`@ratio_${t}`,act:n=>{const o={A:hn,B:hn,C:hn},i=t==="X:D"?"D":"C";n.push(new mw([{label:"A",get:()=>o.A,set:s=>o.A=s},{label:"B",get:()=>o.B,set:s=>o.B=s},{label:i,get:()=>o.C,set:s=>o.C=s}],`@ratio_${t}`,s=>{try{const r=t==="X:D"?ln(Nt(o.A,o.C),o.B):ln(Nt(o.B,o.C),o.A);s.setAns(Ot(r)),s.push(new gw(`@ratio_${t}`,[{label:"X=",value:s.show(Ot(r),{k:"auto"}),right:!0,num:Ot(r)}]))}catch(r){if(!(r instanceof hr))throw r;s.push(new Ca([`@err_${r.code}`]))}}))}}))))}const yne=["npd","ncd","inv","bpd","bcd","ppd","pcd"],kH={npd:{fields:["x","σ","μ"],list:!0,out:"p=",f:([e,t,n])=>zte(e,t,n)},ncd:{fields:["@lower","@upper","σ","μ"],list:!1,out:"P=",f:([e,t,n,o])=>qte(e,t,n,o)},inv:{fields:["@area","σ","μ"],list:!1,out:"xInv=",f:([e,t,n])=>Kte(e,t,n)},bpd:{fields:["x","N","p"],list:!0,out:"P=",f:([e,t,n])=>yH(e,t,n)},bcd:{fields:["x","N","p"],list:!0,out:"P=",f:([e,t,n])=>Vte(e,t,n)},ppd:{fields:["x","λ"],list:!0,out:"P=",f:([e,t])=>bH(e,t)},pcd:{fields:["x","λ"],list:!0,out:"P=",f:([e,t])=>Gte(e,t)}};function bne(e){e.replace(new An(yne.map(t=>({label:`@dist_${t}`,act:n=>vne(n,t)}))))}function vne(e,t){if(!kH[t].list)return HS(e,t,!1);e.push(new An([{label:"@list",act:o=>kne(o,t)},{label:"@variable",act:o=>HS(o,t,!1)}],`@dist_${t}`))}function HS(e,t,n,o){const i=kH[t],s=n?i.fields.slice(1):i.fields,r=s.map(a=>a==="σ"?Ui:hn);e.push(new mw(s.map((a,l)=>({label:a.startsWith("@")?a:`${a}`,get:()=>r[l],set:c=>r[l]=c})),`@dist_${t}`,a=>{try{if(n&&o){const c=o.map(u=>Rt(i.f([u.v,...r.map(h=>h.v)])));a.push(new fl({title:`@dist_${t}`,cols:["X","Ans"],numbered:!0,rows:()=>o.length,get:(u,h)=>h===0?o[u]:c[u],set:()=>{},readOnly:!0}));return}const l=Rt(i.f(r.map(c=>c.v)));a.setAns(Ot(l)),a.push(new gw(`@dist_${t}`,[{label:i.out,value:a.show(Ot(l),{k:"auto"}),right:!0,num:Ot(l)}]))}catch(l){if(!(l instanceof hr))throw l;a.push(new Ca([`@err_${l.code}`]))}}))}function kne(e,t){const n=[];e.push(new fl({title:`@dist_${t}`,cols:["X"],numbered:!0,rows:()=>n.length,grow:45,get:o=>n[o],set:(o,i,s)=>{i<0?n.splice(o,1):s&&(n[o]=s)},onEquals:o=>{n.length&&HS(o,t,!0,n)}}))}function wne(e){const t=new pm("f(x)=");t.ed.root=Nr(e.tableF),i5(t.ed),e.replace(new G7(t,"f"))}class G7{constructor(t,n){xe(this,"scr");xe(this,"which");this.scr=t,this.which=n}view(t){return{...this.scr.view(t),head:this.which==="f"?"f(x)=":"g(x)="}}key(t,n){if(n==="="){const o=Nr(this.scr.ed.root);if(this.which==="f"?t.tableF=o:t.tableG=o,this.which==="f"&&t.setup.tableG){const i=new pm("g(x)=");i.ed.root=Nr(t.tableG),i5(i.ed),t.push(new G7(i,"g"));return}return xne(t)}if(n==="ac"&&this.which==="g")return t.pop();if(!["optn","calc","S-calc","sto"].includes(n)&&!pw(t,this.scr.ed,n)){if(n==="ac"){this.scr.ed=ug();return}Mm(t,this.scr.ed,n)}}}function xne(e){const t=e.tableRange;e.push(new mw([{label:"@start",get:()=>t.start,set:n=>t.start=n},{label:"@end",get:()=>t.end,set:n=>t.end=n},{label:"@step",get:()=>t.step,set:n=>t.step=n}],"@tableRange",n=>{try{const o=n.setup.tableG&&n.tableG.length>0,i=o?30:45,{start:s,end:r,step:a}=t;(a.v===0||(r.v-s.v)/a.v<0)&&He("range");const l=Math.floor((r.v-s.v)/a.v+1e-9)+1;l>i&&He("range");const c=n.tableF.length?Br(n.tableF):void 0,u=o?Br(n.tableG):void 0,h=[],d={...n.ctx(),vars:{...n.vars}},f=(v,b)=>{if(v){d.vars.x=Ot(b);try{return _n(Vi(v,d))}catch(k){if(!(k instanceof hr))throw k;return}}};for(let v=0;v<l;v++){const b=Un(s,Nt(a,_t(v)));h.push([b,f(c,b),f(u,b)])}const g=["x","f(x)",...o?["g(x)"]:[]];n.push(new fl({title:"@modeTable",cols:g,numbered:!0,rows:()=>h.length,get:(v,b)=>{var k;return(k=h[v])==null?void 0:k[b]},set:()=>{},readOnly:!0,decimal:!0}))}catch(o){if(!(o instanceof hr))throw o;n.push(new Ca([`@err_${o.code}`]))}}))}const Ip={sum:e=>e?["Σx","Σx²","Σy","Σy²","Σxy","Σx³","Σx²y","Σx⁴"]:["Σx","Σx²"],var:e=>e?["n","x̄","σ²x","σx","s²x","sx","ȳ","σ²y","σy","s²y","sy"]:["n","x̄","σ²x","σx","s²x","sx"],minmax:(e,t)=>e?["minX","maxX","minY","maxY"]:t==="group"?["minX","Q1","Med","Q3","maxX","Mo","ΔQ","R"]:["minX","Q1","Med","Q3","maxX"],reg:(e,t)=>t==="quad"?["a","b","c","x̂1","x̂2","ŷ"]:["a","b","r","x̂","ŷ"]};function U7(e,t=!0){const n=new An(mH.map(o=>({label:`@reg_${o}`,act:i=>{if(i.stat.type!==o){const s=r=>r==="group"?2:r==="1var"?0:1;s(i.stat.type)!==s(o)&&(i.stat.rows=[]),i.stat.type=o}X7(i)}})));t?e.replace(n):e.push(n)}function xM(e){return e.stat.type==="group"?["@grpFrom","@grpTo","@freq"]:["x",...R7(e.stat.type)?["y"]:[],...e.setup.freq?["@freq"]:[]]}function X7(e){const t=e.stat,n=o=>t.type==="group"?["x","y","f"][o]:xM(e)[o]==="@freq"?"f":xM(e)[o];e.push(new fl({cols:xM(e),numbered:!0,rows:()=>t.rows.length,grow:t.type==="group"?40:e.setup.freq?t.type==="1var"?80:40:t.type==="1var"?160:80,get:(o,i)=>{const s=t.rows[o];if(!s)return;const r=n(i);return r==="f"?s.f??Ui:r==="y"?s.y??hn:s.x},set:(o,i,s)=>{if(i<0){t.rows.splice(o,1);return}if(!s)return;t.rows[o]||(t.rows[o]={x:hn,...t.type!=="1var"?{y:hn}:{}});const r=n(i);t.rows[o]={...t.rows[o],[r]:s}},onAc:o=>o.push(xH()),optn:o=>wH(o,!0)}))}function hj(e,t){try{const n=fH(e.stat.rows,e.stat.type),o=R7(e.stat.type),i=e.stat.type==="group"?["n","x̄","σ²x","σx","s²x","sx","Mo","Q1","Med","Q3","ΔQ","R","minX","maxX","Σx","Σx²"]:t?Ip.reg(o,e.stat.type).filter(a=>!a.includes("̂")):[...Ip.var(o,e.stat.type).slice(1,2),...Ip.sum(o,e.stat.type).slice(0,2),...Ip.var(o,e.stat.type).filter(a=>a!=="x̄"),...Ip.minmax(o,e.stat.type),...o?Ip.sum(o,e.stat.type).slice(2):[]],s=new Set,r=[];for(const a of i){if(s.has(a)||n[a]===void 0||Number.isNaN(n[a]))continue;s.add(a);const l=hl(Rt(n[a]));r.push({label:`${a}=`,value:e.showShort(l),right:!0,num:Ot(l)})}e.push(new rne(r,t?`@reg_${e.stat.type}`:e.stat.type==="group"?"@groupCalc":o?"@twoVarCalc":"@oneVarCalc"))}catch(n){if(!(n instanceof hr))throw n;e.push(new Ca([`@err_${n.code}`]))}}function wH(e,t,n){const o=R7(e.stat.type),i=[{label:"@selectType",act:s=>U7(s,!1)},{label:"@editor",act:s=>t?void 0:X7(s)},{label:e.stat.type==="group"?"@groupCalc":o?"@twoVarCalc":"@oneVarCalc",act:s=>hj(s,!1)}];if(o&&i.push({label:"@regCalc",act:s=>hj(s,!0)}),t&&i.push({label:"@statCalc",act:s=>s.push(xH())}),n){const s=(r,a)=>({label:a,act:l=>l.push(new An(Ip[r](o,l.stat.type).map(c=>({label:c,act:u=>c.includes("̂")?H7(n,u,`s:${c}`):fw(n,u,`s:${c}`)})),a))});i.push(s("sum","@summation"),s("var","@variable"),s("minmax","@minmax")),o&&i.push(s("reg","@regression"))}return new An(i)}function xH(){const e=new pm;return e.head="@statCalc",new class{view(t){return e.view(t)}more(){return e.more()}key(t,n){if(n==="optn")return t.push(wH(t,!1,e));e.key(t,n)}}}function Mne(){const e=new pm("@modeVerify");return new class{view(t){return e.view(t)}key(t,n){if(n==="optn")return t.push(new An(["=","≠",">","<","≥","≤"].map(o=>({label:o,act:i=>fw(e,i,o)}))));if(n==="="&&e.editing&&!Qy(e.ed)){const o=Nr(e.ed.root);try{const i=Br(o),s=t.ctx(),r=zS(i,s);e.shown={input:o,form:{k:"auto"},lines:[{label:r?"@true":"@false",value:[]}]},e.editing=!1}catch(i){e.fail(o,i)}return}e.key(t,n)}}}function zS(e,t){e.k!=="rel"&&He("syntax");const n=e;if(n.a.k==="rel"){const c=n.a;return zS(c,t)&&zS({k:"rel",op:n.op,a:c.b,b:n.b},t)}const o=Ps(Vi(n.a,t)),i=Ps(Vi(n.b,t)),s=_u(o.re,i.re)&&_u(o.im,i.im);if(n.op==="=")return s;if(n.op==="≠")return!s;const r=_n(o),a=_n(i),l=qee(r,a);return n.op==="<"?l<0:n.op===">"?l>0:n.op==="≤"?l<=0:l>=0}function Sne(){const e=o=>i=>{const s=o.freq!==void 0&&o.freq!==i.setup.freq;i.setup={...i.setup,...o},s&&(i.stat={type:i.stat.type,rows:[]},i.mode==="stat"&&(U7(i),X7(i))),i.changed()},t=(o,i)=>({label:o,act:s=>s.push(new An(i.map(([r,a])=>({label:r,act:e(a)})),o))}),n=o=>i=>i.push(new An(Array.from({length:10},(s,r)=>({label:String(r),key:String(r),act:e({fmt:{k:o,n:r}})})),o==="fix"?"@fixTitle":"@sciTitle"));return new An([t("@inputOutput",[["@ioMM",{io:"MM"}],["@ioMD",{io:"MD"}],["@ioLL",{io:"LL"}],["@ioLD",{io:"LD"}]]),t("@angleUnit",[["@degree",{angle:"deg"}],["@radian",{angle:"rad"}],["@gradian",{angle:"gra"}]]),{label:"@numberFormat",act:o=>o.push(new An([{label:"Fix",act:n("fix")},{label:"Sci",act:n("sci")},{label:"Norm",act:i=>i.push(new An([{label:"Norm 1",act:e({fmt:{k:"norm",n:1}})},{label:"Norm 2",act:e({fmt:{k:"norm",n:2}})}],"Norm"))}],"@numberFormat"))},t("@engSymbol",[["@on",{engSym:!0}],["@off",{engSym:!1}]]),t("@fractionResult",[["ab/c",{frac:"mixed"}],["d/c",{frac:"improper"}]]),t("@complexSetup",[["a+bi",{cplx:"rect"}],["r∠θ",{cplx:"polar"}]]),t("@statistics",[["@freqOn",{freq:!0}],["@freqOff",{freq:!1}]]),t("@equationSetup",[["@complexRootsOn",{eqComplex:!0}],["@complexRootsOff",{eqComplex:!1}]]),t("@tableSetup",[["f(x)",{tableG:!1}],["f(x),g(x)",{tableG:!0}]]),t("@recurringDec",[["@on",{recur:!0}],["@off",{recur:!1}]]),t("@decimalMark",[["@dot",{comma:!1}],["@comma",{comma:!0}]]),t("@digitSeparator",[["@on",{sep:!0}],["@off",{sep:!1}]])],"@setupTitle")}class Cne{constructor(t){xe(this,"what");this.what=t}view(){return{k:"message",lines:["@resetAsk",`@reset_${this.what}`,"@resetYes","@resetCancel"]}}key(t,n){if(n==="ac"||n==="on")return t.pop();if(n!=="=")return;const o=this.what;o!=="memory"&&(t.setup={...dw}),o!=="setup"&&t.clearMemory(),o==="memory"?t.pop():(t.base=10,t.setMode("calc")),t.changed(),t.push(new Ca(["@resetDone",`@reset_${o}`,"@pressAc"]))}}function Tne(){return new An(["setup","memory","all"].map(e=>({label:`@reset_${e}`,act:t=>t.push(new Cne(e))})),"@resetTitle")}class _ne{constructor(){xe(this,"setup",{...dw});xe(this,"mode","calc");xe(this,"shift",!1);xe(this,"alpha",!1);xe(this,"insertMode",!1);xe(this,"flash","");xe(this,"vars",{});xe(this,"ans",Ot(hn));xe(this,"preAns",Ot(hn));xe(this,"mats",{});xe(this,"vecs",{});xe(this,"stat",{type:"1var",rows:[]});xe(this,"tableF",[]);xe(this,"tableG",[]);xe(this,"tableRange",{start:Ui,end:_t(5),step:Ui});xe(this,"stack",[]);xe(this,"random",Math.random);xe(this,"onChange");xe(this,"off",!1);xe(this,"base",10);this.setMode("calc")}changed(){var t;(t=this.onChange)==null||t.call(this)}top(){return this.stack[this.stack.length-1]}push(t){this.stack.push(t)}pop(){this.stack.length>1&&this.stack.pop()}replace(t){this.stack=[t]}setMode(t,n=!1){switch(this.mode=t,this.insertMode=!1,t){case"matrix":this.replace(new pm),n&&lj(this);return;case"vector":this.replace(new pm),n&&cj(this);return;case"eq":return hne(this);case"ineq":return mne(this);case"ratio":return gne(this);case"round":return mnRoundMenu(this);case"dist":return bne(this);case"table":return wne(this);case"stat":return U7(this);case"verify":return this.replace(Mne());default:this.replace(new pm)}}ctx(){let t;const n=()=>t??(t=fH(this.stat.rows,this.stat.type));return{angle:this.setup.angle,complex:this.mode==="cmplx",base:this.mode==="base"?this.base:void 0,vars:this.vars,ans:this.ans,preAns:this.preAns,mats:this.mats,vecs:this.vecs,stat:this.mode==="stat"?o=>{const i=n()[o];return(i===void 0||Number.isNaN(i))&&He("math"),hl(Rt(i))}:void 0,estimate:this.mode==="stat"?(o,i)=>Ot(hl(Rt(Hte(n(),this.stat.type,o,i.v)))):void 0,random:this.random,round:o=>this.roundShown(o),deadline:Date.now()+8e3}}compute(t){return Vi(t,this.ctx())}setAns(t){this.preAns=this.ans,this.ans=t,this.changed()}roundShown(t){const n=this.setup.fmt;return n.k==="fix"?Rt(Number(t.v.toFixed(n.n))):n.k==="sci"?Rt(Number(t.v.toExponential((n.n||10)-1))):Rt(Number(t.v.toPrecision(10)))}show(t,n,o){return this.mode==="base"?this.showBase(t.re):jte(t,this.setup,n,this.mode==="cmplx"?o:!1)}showShort(t){const n=l0(t,this.setup,{k:"auto"});return n.every(i=>i.k==="t"||i.k==="frac")&&n.length<=10?n:H0(Number(t.v.toPrecision(6)),this.setup)}showDecimal(t){return H0(Number(t.v.toPrecision(6)),this.setup)}showBase(t){const n=E7(t)??0n;return this.base===10?[...String(n)].map(s=>Bt(s==="-"?"neg":s)):[...BigInt.asUintN(32,n).toString(this.base).toUpperCase()].map(s=>Bt(/[A-F]/.test(s)?`h${s}`:s))}optnMenu(t){const n=(...c)=>u=>fw(t,u,...c),o=c=>u=>H7(t,u,c),i=(c,u)=>({label:c,act:h=>h.push(new An(u,c))}),s=i("@hyperbolic",["sinh(","cosh(","tanh(","sinh⁻¹(","cosh⁻¹(","tanh⁻¹("].map(c=>({label:c.replace("(",""),act:n(c)}))),r=i("@angleUnitOptn",[{label:"°",act:o("deg")},{label:"ʳ",act:o("rad")},{label:"ᵍ",act:o("gra")}]),a=i("@engSymbol",pte.map(c=>({label:c,act:o(`e:${c}`)}))),l=[];switch(this.mode){case"cmplx":l.push({label:"@argument",act:n("Arg(")},{label:"@conjugate",act:n("Conjg(")},{label:"@realPart",act:n("ReP(")},{label:"@imagPart",act:n("ImP(")},{label:"▸r∠θ",act:o("→pol")},{label:"▸a+bi",act:o("→rect")},r,a);break;case"base":{const c=u=>h=>{h.base=u,h.changed()};l.push(i("@baseConv",[{label:"DEC",act:c(10)},{label:"HEX",act:c(16)},{label:"BIN",act:c(2)},{label:"OCT",act:c(8)}]),i("@logicOp",["and","or","xor","xnor"].map(u=>({label:u,act:n(u)})).concat([{label:"Not",act:n("Not(")},{label:"Neg",act:n("Neg(")}])),i("@basePrefix",[{label:"d",act:n("p:d")},{label:"h",act:n("p:h")},{label:"b",act:n("p:b")},{label:"o",act:n("p:o")}]));break}case"matrix":l.push({label:"@defineMatrix",act:c=>lj(c)},{label:"@editMatrix",act:c=>c.push(new An(["MatA","MatB","MatC","MatD"].filter(u=>c.mats[u]).map(u=>({label:u,act:h=>h.push(K7(h,u))})),"@editMatrix"))},...["MatA","MatB","MatC","MatD","MatAns"].map(c=>({label:c,act:n(c)})),{label:"@determinant",act:n("det(")},{label:"@transposition",act:n("Trn(")},{label:"@identity",act:n("Identity(")});break;case"vector":l.push({label:"@defineVector",act:c=>cj(c)},{label:"@editVector",act:c=>c.push(new An(["VctA","VctB","VctC","VctD"].filter(u=>c.vecs[u]).map(u=>({label:u,act:h=>h.push(W7(h,u))})),"@editVector"))},...["VctA","VctB","VctC","VctD","VctAns"].map(c=>({label:c,act:n(c)})),{label:"@dotProduct",act:n("dot")},{label:"@angleVec",act:n("Angle(")},{label:"@unitVector",act:n("UnitV(")});break;default:l.push(s,r,a)}return new An(l)}press(t){if(this.off){t==="on"&&(this.off=!1);return}if(t==="shift"){this.shift=!this.shift,this.alpha=!1;return}if(t==="alpha"){this.alpha=!this.alpha,this.shift=!1;return}const n=this.shift?`S-${t}`:this.alpha?`A-${t}`:t;if(this.shift=!1,this.alpha=!1,this.flash="",n==="menu"){this.push(new An(ij.map(o=>({label:Qte[o],act:i=>{o==="stat"&&(i.stat={type:i.stat.type,rows:[]}),i.setMode(o,!0),i.changed()}})),void 0,!0));return}if(n==="S-menu"){this.push(Sne());return}if(n==="S-9"){this.push(Tne());return}if(n==="S-ac"){this.off=!0;return}if(this.mode==="base"){const o={sq:10,pow:16,log:2,ln:8}[n];if(o){this.base=o,this.changed();return}}if(n==="on"){this.setMode(this.mode);return}this.top().key(this,n),this.changed()}view(){return this.top().view(this)}tap(t){var n,o;this.shift=this.alpha=!1,(o=(n=this.top()).tap)==null||o.call(n,this,t)}status(){var i,s;const t=((s=(i=this.top()).more)==null?void 0:s.call(i,this))??{up:!1,down:!1},n=this.setup.fmt,o={cmplx:"i",base:{2:"Bin",8:"Oct",10:"Dec",16:"Hex"}[this.base],matrix:"Mat",vector:"Vct",stat:"Stat",dist:"Dist",table:"Tbl",eq:"Eq",ineq:"Ineq",verify:"Vrf",ratio:"Rto",round:"Rnd"};return{shift:this.shift,alpha:this.alpha,sto:this.flash==="sto",rcl:!1,m:!!this.vars.M&&!(On(this.vars.M.re)&&On(this.vars.M.im)),angle:this.setup.angle==="deg"?"D":this.setup.angle==="rad"?"R":"G",fmt:n.k==="fix"?"FIX":n.k==="sci"?"SCI":void 0,mode:o[this.mode],insert:this.insertMode,up:t.up,down:t.down}}clearMemory(){this.vars={},this.ans=Ot(hn),this.preAns=Ot(hn),this.mats={},this.vecs={},this.stat={type:this.stat.type,rows:[]}}save(){return{v:1,setup:this.setup,mode:this.mode,base:this.base,vars:Object.fromEntries(Object.entries(this.vars).filter(([,t])=>t).map(([t,n])=>[t,qS(n)])),ans:dj(this.ans),preAns:dj(this.preAns),mats:Object.fromEntries(Object.entries(this.mats).filter(([,t])=>t).map(([t,n])=>[t,n.m.map(o=>o.map(bu))])),vecs:Object.fromEntries(Object.entries(this.vecs).filter(([,t])=>t).map(([t,n])=>[t,n.v.map(bu)])),stat:{type:this.stat.type,rows:this.stat.rows.map(t=>({x:bu(t.x),y:t.y&&bu(t.y),f:t.f&&bu(t.f)}))},tableF:this.tableF,tableG:this.tableG}}load(t){const n=t;if(!(!n||typeof n!="object"||n.v!==1)){try{this.setup=Ane(n.setup),ij.includes(n.mode)&&(this.mode=n.mode),[2,8,10,16].includes(n.base)&&(this.base=n.base);const o=n.vars;if(o&&typeof o=="object")for(const[a,l]of Object.entries(o))/^[A-FMxyz]$/.test(a)&&(this.vars[a]=MH(l));this.ans=pj(n.ans),this.preAns=pj(n.preAns);const i=n.mats;if(i&&typeof i=="object")for(const[a,l]of Object.entries(i))/^Mat[A-D]$/.test(a)&&Array.isArray(l)&&(this.mats[a]={k:"mat",m:l.map(c=>c.map(vu))});const s=n.vecs;if(s&&typeof s=="object")for(const[a,l]of Object.entries(s))/^Vct[A-D]$/.test(a)&&Array.isArray(l)&&(this.vecs[a]={k:"vec",v:l.map(vu)});const r=n.stat;r&&mH.includes(r.type)&&Array.isArray(r.rows)&&(this.stat={type:r.type,rows:r.rows.map(a=>({x:vu(a.x),...a.y?{y:vu(a.y)}:{},...a.f?{f:vu(a.f)}:{}}))}),Array.isArray(n.tableF)&&(this.tableF=n.tableF),Array.isArray(n.tableG)&&(this.tableG=n.tableG)}catch{}this.setMode(this.mode)}}}function bu(e){return e.x?{v:e.v,x:e.x.map(t=>[String(t.q.n),String(t.q.d),String(t.r),t.pi])}:{v:e.v}}function vu(e){const t=e;if(!t||typeof t!="object"||typeof t.v!="number"||!Number.isFinite(t.v))throw new Error("bad");return Array.isArray(t.x)?{v:t.v,x:t.x.map(([n,o,i,s])=>({q:Mc(BigInt(n),BigInt(o)),r:BigInt(i),pi:s?1:0}))}:Rt(t.v)}const qS=e=>({re:bu(e.re),im:bu(e.im)});function MH(e){const t=e;return{k:"num",re:vu(t.re),im:vu(t.im)}}function dj(e){return e.k==="num"?{k:"num",...qS(e)}:e.k==="multi"?{k:"num",...qS(e.vals[0])}:e.k==="mat"?{k:"mat",m:e.m.map(t=>t.map(bu))}:{k:"vec",v:e.v.map(bu)}}function pj(e){try{const t=e;return t.k==="mat"?{k:"mat",m:t.m.map(n=>n.map(vu))}:t.k==="vec"?{k:"vec",v:t.v.map(vu)}:MH(t)}catch{return Ot(hn)}}function Ane(e){const t=e&&typeof e=="object"?e:{},n=dw,o=(a,l,c)=>a.includes(l)?l:c,i=(a,l)=>typeof a=="boolean"?a:l,s=t.fmt;let r=n.fmt;return s&&s.k==="norm"&&(s.n===1||s.n===2)?r={k:"norm",n:s.n}:s&&(s.k==="fix"||s.k==="sci")&&Number.isInteger(s.n)&&s.n>=0&&s.n<=9&&(r={k:s.k,n:s.n}),{io:o(["MM","MD","LL","LD"],t.io,n.io),angle:o(["deg","rad","gra"],t.angle,n.angle),fmt:r,engSym:i(t.engSym,n.engSym),frac:o(["mixed","improper"],t.frac,n.frac),cplx:o(["rect","polar"],t.cplx,n.cplx),freq:i(t.freq,n.freq),eqComplex:i(t.eqComplex,n.eqComplex),tableG:i(t.tableG,n.tableG),recur:i(t.recur,n.recur),comma:i(t.comma,n.comma),sep:i(t.sep,n.sep)}}



    

    // =========================================================================
    // Mode D: Quy tròn số gần đúng (Toán 10 — SGK GDPT 2018)
    // =========================================================================
    const MN_PLACE_NAMES = {
      9: "Tỉ",
      8: "Trăm triệu",
      7: "Chục triệu",
      6: "Triệu",
      5: "Trăm nghìn",
      4: "Chục nghìn",
      3: "Nghìn",
      2: "Trăm",
      1: "Chục",
      0: "Đơn vị",
      [-1]: "Phần chục",
      [-2]: "Phần trăm",
      [-3]: "Phần nghìn",
      [-4]: "Phần chục nghìn",
      [-5]: "Phần trăm nghìn",
      [-6]: "Phần triệu"
    };

    const MN_PLACE_PICK_LIST = [
      { k: -1, label: "Phần chục (10⁻¹)" },
      { k: -2, label: "Phần trăm (10⁻²)" },
      { k: -3, label: "Phần nghìn (10⁻³)" },
      { k: -4, label: "Phần chục nghìn (10⁻⁴)" },
      { k: 0,  label: "Đơn vị (10⁰)" },
      { k: 1,  label: "Chục (10¹)" },
      { k: 2,  label: "Trăm (10²)" },
      { k: 3,  label: "Nghìn (10³)" },
      { k: 4,  label: "Chục nghìn (10⁴)" },
      { k: 5,  label: "Trăm nghìn (10⁵)" },
      { k: 6,  label: "Triệu (10⁶)" }
    ];

    function mnToExactFrac(val) {
      const q = ms(val);
      if (q) return q;
      if (!val || !Number.isFinite(val.v)) He("math");
      if (val.v === 0) return { n: 0n, d: 1n };
      const neg = val.v < 0;
      const s = Math.abs(val.v).toExponential(14);
      const m = /^(\d)(?:\.(\d+))?e([+-]?\d+)$/.exec(s);
      if (!m) He("math");
      const raw = m[1] + (m[2] || "");
      const exp = Number(m[3]) - (m[2] ? m[2].length : 0);
      if (Math.abs(exp) > 150) He("range");
      let n = BigInt(raw);
      let d = 1n;
      if (exp >= 0) n *= 10n ** BigInt(exp);
      else d = 10n ** BigInt(-exp);
      return Mc(neg ? -n : n, d);
    }

    function mnLtPow10(n, d, k) {
      if (k >= 0) return n < d * (10n ** BigInt(k));
      return n * (10n ** BigInt(-k)) < d;
    }

    // Tìm hàng làm tròn 10^k thấp nhất sao cho d < 10^k (tức 10^(k-1) <= d < 10^k)
    function mnRoundingPlaceFromD(dVal) {
      if (!dVal || !Number.isFinite(dVal.v) || dVal.v <= 0 || On(dVal)) He("math");
      const q = mnToExactFrac(dVal);
      if (q.n <= 0n) He("math");
      let k = Math.floor(Math.log10(dVal.v)) + 1;
      let guard = 0;
      while (!mnLtPow10(q.n, q.d, k)) {
        k++;
        if (++guard > 200) He("range");
      }
      guard = 0;
      while (mnLtPow10(q.n, q.d, k - 1)) {
        k--;
        if (++guard > 200) He("range");
      }
      if (k < -95 || k > 95) He("range");
      return k;
    }

    // Quy tròn chính xác (nửa làm tròn ra xa 0 — đúng quy tắc SGK: <5 giữ nguyên, >=5 tăng 1)
    function mnRoundToPlace(aVal, k) {
      if (!Number.isInteger(k) || k < -95 || k > 95) He("range");
      const q = mnToExactFrac(aVal);
      const isNeg = q.n < 0n;
      const P = isNeg ? -q.n : q.n;
      const Q = q.d;
      let num, den;
      if (k >= 0) {
        num = P;
        den = Q * (10n ** BigInt(k));
      } else {
        num = P * (10n ** BigInt(-k));
        den = Q;
      }
      const quot = num / den;
      const rem = num % den;
      const M = rem * 2n >= den ? quot + 1n : quot;
      const neg = M === 0n ? false : isNeg;
      let rq;
      if (M === 0n) {
        rq = { n: 0n, d: 1n };
      } else if (k >= 0) {
        rq = { n: (neg ? -1n : 1n) * M * (10n ** BigInt(k)), d: 1n };
      } else {
        rq = Mc((neg ? -1n : 1n) * M, 10n ** BigInt(-k));
      }
      const numV = M === 0n ? 0 : (neg ? -1 : 1) * Number(M) * Math.pow(10, k);
      const val = (Math.abs(k) <= 28 && M < 10n ** 28n)
        ? xg([{ q: rq, r: 1n, pi: 0 }], numV)
        : Rt(numV);
      return { val, frac: rq, M, neg, k };
    }

    function mnPow10Half(k) {
      if (k >= 1 && k <= 28) return _t(5n * (10n ** BigInt(k - 1)), 1n);
      if (k === 0) return _t(1n, 2n);
      if (k < 0 && k >= -27) return _t(5n, 10n ** BigInt(1 - k));
      return Rt(0.5 * Math.pow(10, k));
    }

    function mnFracToDecStr(q) {
      if (!q) return null;
      if (q.n === 0n) return "0";
      const neg = q.n < 0n;
      let n = neg ? -q.n : q.n;
      let d = q.d;
      let c2 = 0, c5 = 0;
      while (d % 2n === 0n) { d /= 2n; c2++; }
      while (d % 5n === 0n) { d /= 5n; c5++; }
      if (d !== 1n) return null;
      const p = Math.max(c2, c5);
      if (p > 15) return null;
      if (c2 < p) n *= 2n ** BigInt(p - c2);
      if (c5 < p) n *= 5n ** BigInt(p - c5);
      if (p > 9 && n < 10n ** BigInt(p - 9)) return null;
      const s = n.toString();
      if (p === 0) {
        if (s.length > 14) return null;
        return (neg ? "-" : "") + s;
      }
      const padded = s.padStart(p + 1, "0");
      const intPart = padded.slice(0, padded.length - p);
      const fracPart = padded.slice(padded.length - p).replace(/0+$/, "");
      const out = fracPart ? intPart + "." + fracPart : intPart;
      if (out.length > 15) return null;
      return (neg ? "-" : "") + out;
    }

    function mnShowRoundDec(val, setup) {
      if (!val || On(val)) return [Bt("0")];
      const q = ms(val);
      if (q) {
        const dec = mnFracToDecStr(q);
        if (dec !== null) return vM(dec, setup);
      }
      return H0(val.v, { ...setup, fmt: { k: "norm", n: 2 } });
    }

    function mnShowRoundInput(val, setup) {
      if (!val || On(val)) return [Bt("0")];
      const q = ms(val);
      if (q) {
        const dec = mnFracToDecStr(q);
        if (dec !== null) return vM(dec, setup);
      }
      return l0(val, setup, { k: "auto" });
    }

    function mnFormatRoundedTokens(res, setup) {
      if (res.M === 0n) return [Bt("0")];
      const sign = res.neg ? "-" : "";
      if (res.k >= 0) {
        const digits = res.M.toString() + "0".repeat(res.k);
        if (digits.length <= 14) return vM(sign + digits, setup);
        return H0(res.val.v, { ...setup, fmt: { k: "norm", n: 2 } });
      }
      const p = -res.k;
      if (p <= 12) {
        const padded = res.M.toString().padStart(p + 1, "0");
        const intPart = padded.slice(0, padded.length - p);
        const fracPart = padded.slice(padded.length - p).replace(/0+$/, "");
        const out = fracPart ? intPart + "." + fracPart : intPart;
        if (out.length <= 15 && Math.abs(res.val.v) >= 1e-9) {
          return vM(sign + out, setup);
        }
      }
      return H0(res.val.v, { ...setup, fmt: { k: "norm", n: 2 } });
    }

    function mnPlaceTokens(k) {
      const name = MN_PLACE_NAMES[k];
      const p10 = [Bt("1"), Bt("0"), ul("pow", [fo(String(k))])];
      if (!name) return [Bt("t:Hàng "), ...p10];
      return [Bt("t:" + name + " ("), ...p10, Bt("t:)")];
    }

    function mnFormatInterval(lo, hi, leftBracket, rightBracket, setup) {
      return [
        Bt(leftBracket),
        ...mnShowRoundDec(lo, setup),
        Bt("; "),
        ...mnShowRoundDec(hi, setup),
        Bt(rightBracket)
      ];
    }

    function mnFormatRelPct(relVal, setup) {
      const pct = Math.abs(relVal.v) * 100;
      if (!Number.isFinite(pct)) return [Bt("t:—")];
      if (pct === 0) return [Bt("0"), Bt("%")];
      if (pct >= 1e6 || pct < 1e-4) {
        return [...H0(pct, { ...setup, fmt: { k: "sci", n: 4 } }), Bt("%")];
      }
      const roundedPct = a5(Number(pct.toPrecision(4)).toFixed(6));
      return [...vM(roundedPct, setup), Bt("%")];
    }

    function mnOpenPlacePicker(machine, onPick) {
      machine.push(new An(
        MN_PLACE_PICK_LIST.map(item => ({
          label: item.label,
          act: () => onPick(item.k)
        })),
        "@roundPickPlace"
      ));
    }

    function mnOpenRoundByD(machine) {
      const st = { a: hn, d: _t(1, 100) };
      machine.push(new mw([
        { label: "@roundValA", get: () => st.a, set: v => { st.a = v; }, show: t => mnShowRoundInput(st.a, t.setup) },
        { label: "@roundValD", get: () => st.d, set: v => { st.d = v; }, show: t => mnShowRoundInput(st.d, t.setup) }
      ], "@roundByDTitle", m => {
        try {
          if (On(st.d) || st.d.v <= 0) He("math");
          const k = mnRoundingPlaceFromD(st.d);
          const res = mnRoundToPlace(st.a, k);
          const halfUnit = mnPow10Half(k);
          const diff = uw(si(res.val, st.a));
          const lo = si(st.a, st.d);
          const hi = Un(st.a, st.d);
          const dTotal = Un(st.d, diff);
          m.setAns(Ot(res.val));
          const lines = [
            { label: "@roundLblResult", value: mnFormatRoundedTokens(res, m.setup), right: !0, num: Ot(res.val) },
            { label: "@roundLblPlace", value: mnPlaceTokens(k), right: !0 },
            { label: "@roundLblInterval", value: mnFormatInterval(lo, hi, "[", "]", m.setup), right: !0 },
            { label: "@roundLblHalf", value: mnShowRoundDec(halfUnit, m.setup), right: !0, num: Ot(halfUnit) },
            { label: "@roundLblDiff", value: mnShowRoundDec(diff, m.setup), right: !0, num: Ot(diff) },
            { label: "@roundLblDTotal", value: mnShowRoundDec(dTotal, m.setup), right: !0, num: Ot(dTotal) },
            { label: "@roundLblLo", value: mnShowRoundDec(lo, m.setup), right: !0, num: Ot(lo) },
            { label: "@roundLblHi", value: mnShowRoundDec(hi, m.setup), right: !0, num: Ot(hi) }
          ];
          if (!On(st.a)) {
            const relA = ln(st.d, uw(st.a));
            lines.push({ label: "@roundLblRelA", value: mnFormatRelPct(relA, m.setup), right: !0, num: Ot(relA) });
          }
          m.push(new rne(lines, "@roundResByD"));
        } catch (err) {
          if (!(err instanceof hr)) throw err;
          m.push(new Ca([`@err_${err.code}`]));
        }
      }));
    }

    function mnOpenRoundByPlace(machine) {
      const st = { a: hn, k: 0 };
      machine.push(new mw([
        { label: "@roundValA", get: () => st.a, set: v => { st.a = v; }, show: t => mnShowRoundInput(st.a, t.setup) },
        {
          label: "@roundPlaceRow",
          get: () => _t(st.k),
          set: v => {
            const n = ju(v);
            if (n === void 0 || !ka(v) || n < -20 || n > 20) He("range");
            st.k = n;
          },
          show: () => [Bt("t:◀ "), ...mnPlaceTokens(st.k), Bt("t: ▶")],
          step: dir => { st.k = Math.max(-15, Math.min(15, st.k + dir)); },
          pick: t => mnOpenPlacePicker(t, k => { st.k = k; })
        }
      ], "@roundByPlaceTitle", m => {
        try {
          const res = mnRoundToPlace(st.a, st.k);
          const halfUnit = mnPow10Half(st.k);
          const diff = uw(si(res.val, st.a));
          const lo = si(res.val, halfUnit);
          const hi = Un(res.val, halfUnit);
          const lBr = res.M === 0n ? "(" : (res.neg ? "(" : "[");
          const rBr = res.M === 0n ? ")" : (res.neg ? "]" : ")");
          m.setAns(Ot(res.val));
          const lines = [
            { label: "@roundLblResult", value: mnFormatRoundedTokens(res, m.setup), right: !0, num: Ot(res.val) },
            { label: "@roundLblPlace", value: mnPlaceTokens(st.k), right: !0 },
            { label: "@roundLblHalf", value: mnShowRoundDec(halfUnit, m.setup), right: !0, num: Ot(halfUnit) },
            { label: "@roundLblDiff", value: mnShowRoundDec(diff, m.setup), right: !0, num: Ot(diff) },
            { label: "@roundLblRange", value: mnFormatInterval(lo, hi, lBr, rBr, m.setup), right: !0 }
          ];
          if (!On(res.val)) {
            const relR = ln(halfUnit, uw(res.val));
            lines.push({ label: "@roundLblRelR", value: mnFormatRelPct(relR, m.setup), right: !0, num: Ot(relR) });
          }
          m.push(new rne(lines, "@roundResByPlace"));
        } catch (err) {
          if (!(err instanceof hr)) throw err;
          m.push(new Ca([`@err_${err.code}`]));
        }
      }));
    }

    function mnOpenRoundFromInterval(machine) {
      const st = { lo: hn, hi: Ui };
      machine.push(new mw([
        { label: "@roundValL", get: () => st.lo, set: v => { st.lo = v; }, show: t => mnShowRoundInput(st.lo, t.setup) },
        { label: "@roundValR", get: () => st.hi, set: v => { st.hi = v; }, show: t => mnShowRoundInput(st.hi, t.setup) }
      ], "@roundIntervalTitle", m => {
        try {
          if (qee(st.lo, st.hi) > 0) He("math");
          const a = ln(Un(st.lo, st.hi), _t(2));
          const d = ln(si(st.hi, st.lo), _t(2));
          if (On(d)) {
            m.setAns(Ot(a));
            m.push(new rne([
              { label: "@roundLblExactEq", value: mnShowRoundDec(a, m.setup), right: !0, num: Ot(a) },
              { label: "@roundLblMidD", value: [Bt("0")], right: !0, num: Ot(hn) }
            ], "@roundResInterval"));
            return;
          }
          const k = mnRoundingPlaceFromD(d);
          const res = mnRoundToPlace(a, k);
          const halfUnit = mnPow10Half(k);
          const diff = uw(si(res.val, a));
          m.setAns(Ot(res.val));
          const lines = [
            { label: "@roundLblResult", value: mnFormatRoundedTokens(res, m.setup), right: !0, num: Ot(res.val) },
            { label: "@roundLblPlace", value: mnPlaceTokens(k), right: !0 },
            { label: "@roundLblMidA", value: mnShowRoundDec(a, m.setup), right: !0, num: Ot(a) },
            { label: "@roundLblMidD", value: mnShowRoundDec(d, m.setup), right: !0, num: Ot(d) },
            { label: "@roundLblHalf", value: mnShowRoundDec(halfUnit, m.setup), right: !0, num: Ot(halfUnit) },
            { label: "@roundLblDiff", value: mnShowRoundDec(diff, m.setup), right: !0, num: Ot(diff) }
          ];
          if (!On(a)) {
            const relA = ln(d, uw(a));
            lines.push({ label: "@roundLblRelA", value: mnFormatRelPct(relA, m.setup), right: !0, num: Ot(relA) });
          }
          m.push(new rne(lines, "@roundResInterval"));
        } catch (err) {
          if (!(err instanceof hr)) throw err;
          m.push(new Ca([`@err_${err.code}`]));
        }
      }));
    }

    function mnOpenRoundError(machine) {
      const st = { exact: hn, approx: hn };
      machine.push(new mw([
        { label: "@roundValExact", get: () => st.exact, set: v => { st.exact = v; }, show: t => mnShowRoundInput(st.exact, t.setup) },
        { label: "@roundValApprox", get: () => st.approx, set: v => { st.approx = v; }, show: t => mnShowRoundInput(st.approx, t.setup) }
      ], "@roundErrorTitle", m => {
        try {
          const deltaAbs = uw(si(st.exact, st.approx));
          m.setAns(Ot(deltaAbs));
          const lines = [
            { label: "@roundLblAbsErr", value: mnShowRoundDec(deltaAbs, m.setup), right: !0, num: Ot(deltaAbs) }
          ];
          if (!On(st.approx)) {
            const rel = ln(deltaAbs, uw(st.approx));
            lines.push({ label: "@roundLblRelPct", value: mnFormatRelPct(rel, m.setup), right: !0, num: Ot(Nt(rel, _t(100))) });
            lines.push({ label: "@roundLblRelDec", value: mnShowRoundDec(rel, m.setup), right: !0, num: Ot(rel) });
          }
          if (!On(deltaAbs)) {
            const k = mnRoundingPlaceFromD(deltaAbs);
            const res = mnRoundToPlace(st.approx, k);
            lines.push({ label: "@roundLblSugPlace", value: mnPlaceTokens(k), right: !0 });
            lines.push({ label: "@roundLblSugVal", value: mnFormatRoundedTokens(res, m.setup), right: !0, num: Ot(res.val) });
          }
          m.push(new rne(lines, "@roundResError"));
        } catch (err) {
          if (!(err instanceof hr)) throw err;
          m.push(new Ca([`@err_${err.code}`]));
        }
      }));
    }

    function mnRoundMenu(machine) {
      machine.replace(new An([
        { label: "@roundByD", act: m => mnOpenRoundByD(m) },
        { label: "@roundByPlace", act: m => mnOpenRoundByPlace(m) },
        { label: "@roundFromInterval", act: m => mnOpenRoundFromInterval(m) },
        { label: "@roundError", act: m => mnOpenRoundError(m) }
      ], "@roundMenuTitle"));
    }

window.CasioCalc = {
  Dee,
  Bee,
  Machine: _ne,
  D2,
  PS,
  $ee,
  Rounding: {
    placeFromD: mnRoundingPlaceFromD,
    roundToPlace: mnRoundToPlace,
    pow10Half: mnPow10Half,
    fracToDecStr: mnFracToDecStr,
    placeNames: MN_PLACE_NAMES
  }
};



};



(function autoInitCasio() {

    if (window.CasioCalc) return;

    if (typeof window.initCasioEngine === 'function') {

        window.initCasioEngine();

    }

    if (!window.CasioCalc) {

        setTimeout(autoInitCasio, 100);

    }

})();

/* [DM-COPYRIGHT-CORE: DoMiinhMath] Copyright (c) 2026 Đỗ Miinh Math — MinNote Proprietary (TDM-Reservation: 1). */
