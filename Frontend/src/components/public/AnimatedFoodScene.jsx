import React from "react";

export default function AnimatedFoodScene() {
  return (
    <svg className="sa-food-scene" viewBox="0 0 640 500" role="img" aria-label="PIRNAV Super Admin. One Platform. Total Control. Manage, Monitor, Grow. Colorful dishes orbiting around the center.">
      <defs>
        <linearGradient id="foodRice" x1="0" x2="1" y1="0" y2="1"><stop stopColor="#fff3c4" /><stop offset="1" stopColor="#e8bd69" /></linearGradient>
        <linearGradient id="foodBowl" x1="0" x2="1" y1="0" y2="1"><stop stopColor="#fff" /><stop offset="1" stopColor="#bbd9f3" /></linearGradient>
        <linearGradient id="foodCrust" x1="0" x2="0" y1="0" y2="1"><stop stopColor="#ffd078" /><stop offset="1" stopColor="#d9833f" /></linearGradient>
        <linearGradient id="foodFries" x1="0" x2="0" y1="0" y2="1"><stop stopColor="#ffe27a" /><stop offset="1" stopColor="#efa92f" /></linearGradient>
        <linearGradient id="foodCup" x1="0" x2="1" y1="0" y2="1"><stop stopColor="#ff7770" /><stop offset="1" stopColor="#cc343f" /></linearGradient>
        <linearGradient id="foodTomato" x1="0" x2="1" y1="0" y2="1"><stop stopColor="#ff8a71" /><stop offset="1" stopColor="#d74646" /></linearGradient>
        <linearGradient id="foodGreen" x1="0" x2="1" y1="0" y2="1"><stop stopColor="#9bcf72" /><stop offset="1" stopColor="#468d55" /></linearGradient>
        <linearGradient id="foodMeat" x1="0" x2="1" y1="0" y2="1"><stop stopColor="#8b4c3e" /><stop offset="1" stopColor="#4f2c31" /></linearGradient>
        <linearGradient id="foodPink" x1="0" x2="1" y1="0" y2="1"><stop stopColor="#ffb5cf" /><stop offset="1" stopColor="#e66b9a" /></linearGradient>
        <filter id="foodShadow" x="-35%" y="-35%" width="170%" height="180%"><feDropShadow dx="0" dy="7" stdDeviation="6" floodColor="#315b80" floodOpacity=".17" /></filter>
      </defs>

      <g className="sa-food-center" aria-hidden="true">
        <circle className="sa-food-center-ring" cx="320" cy="250" r="86" />
        <text className="sa-food-center-title" x="320" y="239" textAnchor="middle">
          <tspan x="320" dy="0">One Platform</tspan>
          <tspan x="320" dy="21">Total Control.</tspan>
        </text>
        <text className="sa-food-center-subtitle" x="320" y="282" textAnchor="middle">Manage • Monitor • Grow</text>
      </g>

      <g className="sa-food-orbit">
      <g transform="translate(320 100)" filter="url(#foodShadow)">
        <g transform="scale(.46)"><g className="sa-food-counter sa-food-item sa-food-biryani">
          <ellipse cy="36" rx="70" ry="20" fill="url(#foodBowl)" stroke="#8db5d8" strokeWidth="3" />
          <path d="M-58 25c5-28 28-43 57-43s53 15 59 43c-31 16-83 17-116 0Z" fill="url(#foodRice)" stroke="#d7a94f" strokeWidth="3" />
          <path d="M-43 10c16 6 28 4 42-2s28-6 43 2M-34 23c15-7 31-5 45 1s22 4 34-1" fill="none" stroke="#fff8dc" strokeWidth="4" strokeLinecap="round" />
          <path d="M-22-3c6-12 17-14 23-5 4 7-4 14-13 13-8 0-12-3-10-8Zm40 13c4-11 15-13 21-5 4 6-2 13-10 13-7 0-12-2-11-8Z" fill="url(#foodMeat)" />
          <path d="m-7-12 4-9m18 14 7-8m-43 33 4-7m56 7 5-8" stroke="#568f55" strokeWidth="4" strokeLinecap="round" />
          <circle cx="-34" cy="2" r="3" fill="#de6650" /><circle cx="34" cy="-8" r="3" fill="#de6650" />
        </g></g>
      </g>

      <g transform="translate(408 129)" filter="url(#foodShadow)">
        <g transform="scale(.48)"><g className="sa-food-counter sa-food-item sa-food-pizza">
          <path d="M-51-42c34-21 73-18 104-1L13 56c-3 9-15 12-22 5l-66-88c-4-6-1-12 10-15Z" fill="url(#foodCrust)" stroke="#c87538" strokeWidth="3" />
          <path d="M-47-33c29-16 64-14 89-2L8 45c-2 5-8 7-12 2l-55-71c-3-4-1-7 12-9Z" fill="#e34d45" />
          <circle cx="-24" cy="-18" r="9" fill="#b9363e" /><circle cx="12" cy="-15" r="8" fill="#b9363e" />
          <circle cx="-8" cy="9" r="8" fill="#b9363e" /><circle cx="-35" cy="3" r="7" fill="#b9363e" />
          <path d="m-13-28 5 5m27 19 5 5m-44 12 6 4" stroke="#f5d679" strokeWidth="4" strokeLinecap="round" />
          <path d="m-30-4 5-5m34 26 6-6" stroke="#55985b" strokeWidth="4" strokeLinecap="round" />
        </g></g>
      </g>

      <g transform="translate(463 204)" filter="url(#foodShadow)">
        <g transform="scale(.47)"><g className="sa-food-counter sa-food-item sa-food-burger">
          <path d="M-54-5c1-34 23-54 54-54S53-39 54-5c-25 10-83 10-108 0Z" fill="#eaa95d" stroke="#c98043" strokeWidth="3" />
          <ellipse cx="-20" cy="-38" rx="3" ry="2" fill="#fff0bd" /><ellipse cx="8" cy="-45" rx="3" ry="2" fill="#fff0bd" /><ellipse cx="30" cy="-29" rx="3" ry="2" fill="#fff0bd" />
          <path d="M-55-2c18-8 31 5 47 1 17-5 29-7 39 0 9 6 16 0 24-2l-4 15c-9 9-17 0-27 1-15 2-28 12-45 5-12-5-22 0-34 3Z" fill="url(#foodGreen)" />
          <path d="M-52 18c28-7 76-7 104 0l-7 16c-23 8-69 8-91 0Z" fill="url(#foodTomato)" />
          <path d="M-49 36c33-9 65-9 98 0l-3 7c-27 11-65 11-92 0Z" fill="url(#foodMeat)" />
          <path d="M-53 45c34-8 72-8 106 0 0 19-19 30-53 30s-53-11-53-30Z" fill="#e6a354" stroke="#c98043" strokeWidth="3" />
        </g></g>
      </g>

      <g transform="translate(463 296)" filter="url(#foodShadow)">
        <g transform="scale(.4)"><g className="sa-food-counter sa-food-item sa-food-fries">
          <path d="M-32 7v-57m16 57v-68M0 7v-74m16 74v-64m16 64v-52" fill="none" stroke="#bf8534" strokeWidth="15" strokeLinecap="round" />
          <path d="M-32 6v-56m16 56v-67M0 6v-73m16 73v-63m16 63v-51" fill="none" stroke="url(#foodFries)" strokeWidth="10" strokeLinecap="round" />
          <path d="M-45 1c24 8 66 8 90 0L35 57c-1 8-70 8-70 0Z" fill="url(#foodCup)" stroke="#a92f3b" strokeWidth="3" strokeLinejoin="round" />
          <path d="M-39 5c22 6 55 6 78 0" fill="none" stroke="#ffaaa0" strokeWidth="3" strokeLinecap="round" />
          <path d="M-28 17v31m17-30v35M0 18v35m17-35v32" fill="none" stroke="#ff9b91" strokeWidth="2" strokeLinecap="round" opacity=".65" />
        </g></g>
      </g>

      <g transform="translate(408 371)" filter="url(#foodShadow)">
        <g transform="scale(.44)"><g className="sa-food-counter sa-food-item sa-food-dosa">
          <ellipse cy="30" rx="72" ry="19" fill="url(#foodBowl)" stroke="#8db5d8" strokeWidth="3" />
          <path d="M-56 17c-6-38 14-63 50-66 33-3 57 17 58 49-19 18-75 27-108 17Z" fill="url(#foodCrust)" stroke="#cb813e" strokeWidth="3" />
          <path d="M-40-20c17-19 48-20 66-2M-39-7c21-14 48-14 65-2" fill="none" stroke="#ffe2a0" strokeWidth="4" strokeLinecap="round" />
          <ellipse cx="-37" cy="25" rx="14" ry="7" fill="#d66d45" /><ellipse cx="35" cy="25" rx="14" ry="7" fill="#84a956" />
        </g></g>
      </g>

      <g transform="translate(320 400)" filter="url(#foodShadow)">
        <g transform="scale(.48)"><g className="sa-food-counter sa-food-item sa-food-noodles">
          <path d="M-61-5c0 45 25 68 61 68S61 40 61-5Z" fill="url(#foodBowl)" stroke="#83aaca" strokeWidth="3" />
          <ellipse cy="-5" rx="61" ry="20" fill="#fff6dc" stroke="#83aaca" strokeWidth="3" />
          <path d="M-44-8c14-21 21 18 34-4s18 23 32 0 19 11 33-2M-39-13c12 26 21-19 33 5s21-18 32 4 18-14 29 4M-24-15c12-15 14 28 28 4s17 16 27 0" fill="none" stroke="#eabf54" strokeWidth="4" strokeLinecap="round" />
          <circle cx="-28" cy="-15" r="5" fill="#72a65d" /><circle cx="25" cy="-17" r="5" fill="#d95a4a" />
        </g></g>
      </g>

      <g transform="translate(232 371)" filter="url(#foodShadow)">
        <g transform="scale(.52)"><g className="sa-food-counter sa-food-item sa-food-wrap">
          <path d="M-45-47 36-38c17 2 22 14 14 28L7 46c-8 13-22 12-30 0l-34-66c-7-13-2-26 12-27Z" fill="#f0c771" stroke="#c89443" strokeWidth="3" />
          <path d="m-38-33 67 6-18 28-32-6Z" fill="#6aa463" />
          <path d="m-20-7 34 5-18 30c-4 6-11 5-14-1l-13-25Z" fill="#e3574b" />
          <path d="m-35-35 6-5m18 8 5-5m21 3 5-5" stroke="#fff0c5" strokeWidth="3" strokeLinecap="round" />
        </g></g>
      </g>

      <g transform="translate(177 296)" filter="url(#foodShadow)">
        <g transform="scale(.58)"><g className="sa-food-counter sa-food-item sa-food-donut">
          <path d="M0-42c26 0 46 17 46 41S26 41 0 41-46 23-46-1-26-42 0-42Zm0 22c-11 0-18 7-18 19s7 18 18 18S18 10 18-1 11-20 0-20Z" fill="url(#foodCrust)" fillRule="evenodd" stroke="#c77b3b" strokeWidth="3" />
          <path d="M-39-11c9-26 52-32 74-8 8 8 9 17 5 24-5-8-13-10-20-5-8 5-14 4-22-1-8-5-14-6-21 0-7 6-14 5-20 1-2-3-1-7 4-11Z" fill="url(#foodPink)" />
          <path d="m-25-19 4 6m17-13 3 6m18 1 4 6m-29 13 4 6m27-11 4 5" stroke="#fff7d8" strokeWidth="4" strokeLinecap="round" />
        </g></g>
      </g>

      <g transform="translate(177 204)" filter="url(#foodShadow)">
        <g transform="scale(.52)"><g className="sa-food-counter sa-food-item sa-food-sandwich">
          <path d="m-51 20 12-67c2-11 12-15 21-9l65 44c9 6 9 17-1 23-25 16-66 27-97 24-8-1-12-7-10-15Z" fill="#eab66c" stroke="#bc8144" strokeWidth="3" />
          <path d="m-39 11 10-42 56 38c-19 9-43 13-66 10Z" fill="#f2d995" />
          <path d="m-34-9 9-23 51 34-12 8Z" fill="url(#foodGreen)" />
          <path d="m-28 4 7-18 39 25c-15 6-30 8-46 7Z" fill="url(#foodTomato)" />
          <path d="m-38 20 5-16 47 14c-17 6-35 7-52 2Z" fill="#f2d995" />
        </g></g>
      </g>

      <g transform="translate(232 129)" filter="url(#foodShadow)">
        <g transform="scale(.44)"><g className="sa-food-counter sa-food-item sa-food-chicken">
          <path d="M-23 19c-17-7-26-24-22-43 4-21 22-39 45-40 23-2 43 12 48 33 6 23-5 47-25 59-14 8-32 5-46-9Z" fill="url(#foodCrust)" stroke="#b86635" strokeWidth="3.5" strokeLinejoin="round" />
          <path d="M-30-23c7-14 20-23 35-23 11 0 20 5 26 13" fill="none" stroke="#ffe4a5" strokeWidth="6" strokeLinecap="round" opacity=".9" />
          <path d="M-31-4c9 8 20 12 33 12 10 0 19-3 27-9" fill="none" stroke="#c9783d" strokeWidth="3" strokeLinecap="round" opacity=".5" />
          <path d="m-19 16-24 29" fill="none" stroke="#a95f3b" strokeWidth="18" strokeLinecap="round" />
          <path d="m-19 16-24 29" fill="none" stroke="#fff0d4" strokeWidth="12" strokeLinecap="round" />
          <path d="M-43 39c-8-4-15 1-15 9 0 6 5 10 11 10 2 7 10 10 16 6 7-4 7-13 1-18Z" fill="#fff5e2" stroke="#bda98e" strokeWidth="3" strokeLinejoin="round" />
          <path d="M-29-16c6-10 16-16 27-16" fill="none" stroke="#fff3cc" strokeWidth="3" strokeLinecap="round" opacity=".8" />
        </g></g>
      </g>
      </g>
    </svg>
  );
}
