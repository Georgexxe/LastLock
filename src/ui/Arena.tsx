/** A small, original tactical diagram for the sample. All coordinates are local to this drawing. */
const ridges = [
  'M48 85 68 61 146 61 152 74 137 96 104 100 90 124 62 117Z',
  'M62 128 89 137 105 121 139 124 141 154 105 178 109 202 76 220 54 205Z',
  'M123 106 151 96 180 107 186 134 158 150 153 118Z',
  'M174 62 213 63 245 83 219 116 199 120 189 90 163 86Z',
  'M64 254 92 227 118 226 138 202 175 204 189 235 126 298 105 282 114 256 88 260 69 284Z',
  'M158 181 213 137 232 158 217 187 198 209 182 191Z',
  'M261 64 348 63 342 85 317 109 290 105 262 129 236 115Z',
  'M253 139 283 114 307 123 247 183 234 166Z'
]
const groves = [[77,89],[107,75],[77,162],[86,178],[129,143],[195,85],[211,97],[165,121],[302,81],[278,93],[264,143],[140,235],[92,241],[126,268],[184,167]]
const Route = () => <g>
  {ridges.map((d,i)=><g key={i}>
    <path d={d} fill="#071a32" stroke="#0a2139" strokeWidth="7"/>
    <path d={d} transform="translate(-3 -4)" fill="#174562" stroke="#36708b" strokeWidth="1.4"/>
    <path d={d} transform="translate(-4 -9)" fill="url(#terrain)" stroke="#5792a5" strokeWidth="1.2"/>
  </g>)}
  {groves.map(([x,y],i)=><g transform={`translate(${x} ${y})`} key={i}>
    <use href="#pine" x="-10" y="6"/><use href="#pine" x="10" y="4"/><use href="#pine" transform="translate(0 -6) scale(1.32)"/>
  </g>)}
</g>

export function Arena() {
  return <svg className="arena" viewBox="0 0 560 332" aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id="terrain" x2=".25" y2="1">
        <stop stopColor="#39819a"/><stop offset="1" stopColor="#123551"/>
      </linearGradient>
      <linearGradient id="valley" x2="1" y2=".9">
        <stop stopColor="#224361"/><stop offset=".52" stopColor="#0e2b48"/><stop offset="1" stopColor="#102039"/>
      </linearGradient>
      <pattern id="graticule" patternTransform="matrix(1 .19 -.32 .71 146 -8)" width="28" height="28" patternUnits="userSpaceOnUse">
        <path d="M0 28V0H28" fill="none" stroke="#8cc7e5" strokeOpacity=".13"/>
      </pattern>
      <g id="pine">
        <path d="M-10 9 0-14 10 9 0 15Z" fill="#072035"/>
        <path d="M-10 8 0-15 0 12Z" fill="#39a19f"/>
        <path d="M-6 0 0-15 0 4Z" fill="#81d1b2"/>
      </g>
      <g id="turret">
        <ellipse rx="10" ry="8" fill="#08192d" stroke="currentColor" strokeWidth="1.6"/>
        <path d="M-6-13H6V0L0 4-6 0Z" fill="currentColor" opacity=".76"/>
        <path d="M-8-12 0-20 8-12 0-6Z" fill="currentColor" stroke="#fff" strokeWidth="1.1"/>
      </g>
      <g id="base">
        <path d="M-22 0 0-16 22 0 0 17Z" fill="#0c1c38" stroke="currentColor" strokeWidth="2"/>
        <path d="M-12-16 0-38 12-16 0 6Z" fill="currentColor" stroke="#fff" strokeWidth="1.4"/>
        <path d="M-12-16 0-38 0-9Z" fill="white" opacity=".7"/>
        <path d="M0-9 12-16 0 6Z" fill="#102036" opacity=".5"/>
      </g>
    </defs>
    <rect width="560" height="332" fill="url(#graticule)"/>
    <g transform="matrix(1 .19 -.32 .71 146 -8)">
      <rect width="426" height="426" y="14" rx="53" fill="#091525" stroke="#38556f" strokeWidth="2"/>
      <rect width="426" height="426" rx="53" fill="url(#valley)" stroke="#527893" strokeWidth="2"/>
      <path d="M0 2Q42 29 48 70T157 172Q211 185 262 257T359 351L426 405" fill="none" stroke="#1b7197" strokeWidth="35"/>
      <path d="M0 2Q42 29 48 70T157 172Q211 185 262 257T359 351L426 405" fill="none" stroke="#44acc2" strokeDasharray="18 7 4 8" strokeWidth="2"/>
      <path d="M38 388V77Q38 36 76 36H390L38 388H355Q390 388 390 352V36" fill="none" stroke="#507c95" strokeWidth="25" strokeLinejoin="round" opacity=".75"/>
      <path d="M38 388V77Q38 36 76 36H390L38 388H355Q390 388 390 352V36" fill="none" stroke="#99b6cb" strokeWidth="2" strokeDasharray="5 6"/>
      <Route/><g transform="translate(426 426) rotate(180)"><Route/></g>
      <g fill="none" strokeLinecap="round" strokeLinejoin="round" className="play-lines">
        <path d="M352 36H97Q38 36 38 90V165" stroke="#ffc773" strokeWidth="5" pathLength="1"/>
        <path d="M361 65 211 215" stroke="#84ebfa" strokeWidth="5" pathLength="1"/>
      </g>
      <g color="#8dccff">{[[38,251],[38,325],[104,388],[191,388],[113,313],[165,261]].map(([x,y],i)=><use key={i} href="#turret" x={x} y={y}/>)}</g>
      <g color="#ffae78">{[[306,36],[220,36],[390,104],[390,184],[304,122],[263,163]].map(([x,y],i)=><use key={i} href="#turret" x={x} y={y}/>)}</g>
      <use href="#base" x="38" y="388" color="#69c5ff"/><use href="#base" x="390" y="36" color="#ff9766"/>
    </g>
    {[[131,115,'TOP','#ffce87'],[288,182,'MID','#9ef3fc']].map(([x,y,role,color])=>
      <g key={role} transform={`translate(${x} ${y})`} className="pin">
        <circle r="15" fill="#0c192f" stroke={String(color)} strokeWidth="2"/>
        <circle r="7" fill={String(color)}/>
        <rect x="-27" y="-52" width="54" height="27" rx="5" fill={String(color)}/>
        <path d="M-6-26H6L0-19Z" fill={String(color)}/>
        <text textAnchor="middle" y="-33" fontSize="14" letterSpacing="1.2" fontWeight="800" fill="#0a1728">{role}</text>
      </g>)}
  </svg>
}
