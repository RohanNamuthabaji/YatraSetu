/** Original decorative temple diorama. This is an illustration, not a temple photograph. */
export function TempleDiorama() {
  return (
    <div className="temple-diorama" aria-label="Decorative three-dimensional illustration of an Indian temple" role="img">
      <div className="diorama-halo" />
      <div className="diorama-orbit diorama-orbit-one" />
      <div className="diorama-orbit diorama-orbit-two" />
      <svg className="diorama-art" viewBox="0 0 620 520" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <defs>
          <linearGradient id="stoneFace" x1="140" y1="120" x2="470" y2="420" gradientUnits="userSpaceOnUse"><stop stopColor="#F2D9B9"/><stop offset=".52" stopColor="#C78B68"/><stop offset="1" stopColor="#7D5146"/></linearGradient>
          <linearGradient id="stoneSide" x1="420" y1="160" x2="540" y2="390" gradientUnits="userSpaceOnUse"><stop stopColor="#B77A60"/><stop offset="1" stopColor="#573D3B"/></linearGradient>
          <linearGradient id="goldTrim" x1="180" y1="0" x2="430" y2="450" gradientUnits="userSpaceOnUse"><stop stopColor="#F8DDAA"/><stop offset="1" stopColor="#B87548"/></linearGradient>
          <filter id="softShadow" x="50" y="50" width="540" height="450" filterUnits="userSpaceOnUse"><feGaussianBlur stdDeviation="15"/></filter>
        </defs>
        <ellipse cx="315" cy="435" rx="218" ry="34" fill="#080F0D" opacity=".35" filter="url(#softShadow)"/>
        {/* Floating stone plinths */}
        <path d="M94 388 310 322 534 389 316 465 94 388Z" fill="#A66B53" stroke="#F0C99A" strokeOpacity=".7" strokeWidth="2"/>
        <path d="M94 388v28l222 79v-30L94 388Z" fill="#67473F"/>
        <path d="m316 465 218-76v28l-218 78v-30Z" fill="#493B38"/>
        <path d="m130 383 180 61 185-62" stroke="#F3D3A6" strokeOpacity=".8" strokeWidth="3"/>
        <path d="m150 402 160 54 160-56" stroke="#E2B27E" strokeOpacity=".6" strokeWidth="2"/>
        {/* Temple body: front and shaded right return */}
        <path d="m184 235 174-57 139 46-177 62-136-51Z" fill="url(#stoneSide)" stroke="#EBC99B" strokeWidth="2"/>
        <path d="m184 235 136 51v119l-136-49V235Z" fill="url(#stoneFace)" stroke="#F2D7AF" strokeWidth="2"/>
        <path d="m320 286 177-62v120l-177 61V286Z" fill="#795047" stroke="#D6A27B" strokeWidth="2"/>
        {/* Tower tiers */}
        <path d="m202 228 122-42 111 38-123 43-110-39Z" fill="#D6A27B" stroke="#F6D9A9" strokeWidth="2"/>
        <path d="m222 199 102-35 92 32-103 36-91-33Z" fill="#B97C5C" stroke="#F0C99A" strokeWidth="2"/>
        <path d="m240 170 84-29 75 26-85 30-74-27Z" fill="#D8A77A" stroke="#F4D7A8" strokeWidth="2"/>
        <path d="m257 143 67-23 59 21-68 24-58-22Z" fill="#B97C5C" stroke="#F4D7A8" strokeWidth="2"/>
        <path d="m273 117 51-18 45 16-52 19-44-17Z" fill="#E3BD8F" stroke="#F7DDB2" strokeWidth="2"/>
        <path d="M324 99V61l-9-14 9-20 9 20-9 14" fill="#E9C58F" stroke="#F8E0B8" strokeWidth="2"/>
        <circle cx="324" cy="48" r="5" fill="#F7DFAF"/>
        {/* Carved bands and niches */}
        {[0,1,2,3].map((n) => <path key={n} d={`M${205+n*4} ${252+n*20}l111 41`} stroke="#875746" strokeOpacity=".55" strokeWidth="3"/>)}
        <path d="M224 278v89m19-82v89m19-82v89m19-82v89" stroke="#9D654D" strokeOpacity=".75" strokeWidth="3"/>
        <path d="M282 318q38-43 76 0v72h-76v-72Z" fill="#473A36" stroke="#F0C99A" strokeWidth="4"/>
        <path d="M292 319q28-31 56 0v71h-56v-71Z" fill="#172D28"/>
        <path d="M320 318v72" stroke="#DDAA79" strokeWidth="2"/>
        <path d="M300 337q20-21 40 0" stroke="#F3D4A7" strokeWidth="2"/>
        {/* Side columns */}
        {[0,1,2].map((n) => <g key={n} opacity=".85"><path d={`M${365+n*42} ${286-n*14}v93`} stroke="#E5B88B" strokeWidth="8"/><path d={`M${356+n*42} ${282-n*14}h18m-18 8h18`} stroke="#F4D2A3" strokeWidth="4"/></g>)}
        {/* Foreground stair */}
        <path d="m247 398 73 26 76-27-75-27-74 28Z" fill="#D7A47B" stroke="#F2D1A5" strokeWidth="2"/>
        <path d="m247 398v14l73 26v-14l-73-26Z" fill="#815343"/>
        <path d="m320 438 76-27v-14l-76 27v14Z" fill="#5B403A"/>
        <path d="m266 415 54 19 56-20" stroke="#F2D1A5" strokeWidth="2"/>
        {/* Tiny lamp glow */}
        <circle cx="320" cy="349" r="20" fill="#E5A65D" opacity=".14"/>
        <path d="M320 342c-10 10-6 18 0 20 7-3 10-11 0-20Z" fill="#F1C47C"/>
      </svg>
      <div className="diorama-caption"><span className="diorama-caption-dot"/> Heritage, held in depth</div>
      <span className="diorama-disclaimer">Original illustration · not a temple photograph</span>
    </div>
  );
}
