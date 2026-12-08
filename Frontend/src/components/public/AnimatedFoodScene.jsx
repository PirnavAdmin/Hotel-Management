import React from "react";

export default function AnimatedFoodScene() {
  return (
    <svg className="sa-food-scene" viewBox="0 0 640 500" role="img" aria-label="PIRNAV Super Admin. One Platform. Total Control. Manage, Monitor, Grow. Colorful dishes orbiting around the center.">
      <defs>
        <linearGradient id="foodRice" x1="0" x2="1" y1="0" y2="1"><stop stopColor="#fff8d9" /><stop offset=".58" stopColor="#f1d282" /><stop offset="1" stopColor="#d8a74d" /></linearGradient>
        <linearGradient id="foodBowl" x1="0" x2="1" y1="0" y2="1"><stop stopColor="#fff" /><stop offset="1" stopColor="#bbd9f3" /></linearGradient>
        <linearGradient id="foodCrust" x1="0" x2="0" y1="0" y2="1"><stop stopColor="#ffd078" /><stop offset="1" stopColor="#d9833f" /></linearGradient>
        <linearGradient id="foodFries" x1="0" x2="0" y1="0" y2="1"><stop stopColor="#ffe27a" /><stop offset="1" stopColor="#efa92f" /></linearGradient>
        <linearGradient id="foodCup" x1="0" x2="1" y1="0" y2="1"><stop stopColor="#ff7770" /><stop offset="1" stopColor="#cc343f" /></linearGradient>
        <linearGradient id="foodTomato" x1="0" x2="1" y1="0" y2="1"><stop stopColor="#ff8a71" /><stop offset="1" stopColor="#d74646" /></linearGradient>
        <linearGradient id="foodGreen" x1="0" x2="1" y1="0" y2="1"><stop stopColor="#9bcf72" /><stop offset="1" stopColor="#468d55" /></linearGradient>
        <linearGradient id="foodMeat" x1="0" x2="1" y1="0" y2="1"><stop stopColor="#8b4c3e" /><stop offset="1" stopColor="#4f2c31" /></linearGradient>
        <linearGradient id="foodPink" x1="0" x2="1" y1="0" y2="1"><stop stopColor="#ffb5cf" /><stop offset="1" stopColor="#e66b9a" /></linearGradient>
        <linearGradient id="foodCheese" x1="0" x2="0" y1="0" y2="1"><stop stopColor="#ffe88b" /><stop offset="1" stopColor="#f4b938" /></linearGradient>
        <linearGradient id="foodBun" x1="0" x2="0" y1="0" y2="1"><stop stopColor="#f8c879" /><stop offset="1" stopColor="#d98a42" /></linearGradient>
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
          <path d="M-62 24Q0 40 62 24L50 57Q0 75-50 57Z" fill="url(#foodBowl)" stroke="#769bbd" strokeWidth="3.5" strokeLinejoin="round" />
          <path d="M-51 35Q0 48 51 35M-42 51Q0 63 42 51" fill="none" stroke="#8eb5d8" strokeWidth="3" strokeLinecap="round" />
          <ellipse cy="25" rx="65" ry="17" fill="#fffdf7" stroke="#769bbd" strokeWidth="3.5" />
          <path d="M-58 22c6-25 26-43 57-44 30-1 52 17 59 44-29 15-85 17-116 0Z" fill="url(#foodRice)" stroke="#d9b45f" strokeWidth="3" strokeLinejoin="round" />
          <path d="M-43 7c14 5 24 4 38-2s29-6 44 1M-36 19c14-6 27-4 40 1s23 4 35-1" fill="none" stroke="#fffdf0" strokeWidth="4" strokeLinecap="round" />
          <path d="M-20-3c5-11 15-13 21-5 4 6-2 12-10 13-8 1-13-2-11-8Zm32 13c4-10 14-12 20-5 4 6-1 12-9 13-7 0-12-2-11-8Z" fill="url(#foodMeat)" stroke="#633a32" strokeWidth="2.5" />
          <path d="m-6-13 4-8m16 13 6-8m-40 32 4-7m51 5 5-8" stroke="#4f9655" strokeWidth="4" strokeLinecap="round" />
          <circle cx="-35" cy="1" r="4" fill="#df6650" /><circle cx="35" cy="-9" r="4" fill="#df6650" /><circle cx="4" cy="20" r="3" fill="#79a858" />
        </g></g>
      </g>

      <g transform="translate(408 129)" filter="url(#foodShadow)">
        <g transform="scale(.48)"><g className="sa-food-counter sa-food-item sa-food-pizza">
          <path d="M-55-42Q-1-69 56-40L14 53Q9 65-2 57Z" fill="url(#foodBun)" stroke="#ad6938" strokeWidth="4" strokeLinejoin="round" />
          <path d="M-49-39Q-1-60 49-37L12 43Q8 51 1 46L-48-32Q-53-38-49-39Z" fill="url(#foodTomato)" stroke="#bd4940" strokeWidth="2.5" strokeLinejoin="round" />
          <path d="M-43-36Q-1-54 42-34L9 38Q5 44 0 38L-43-30Z" fill="url(#foodCheese)" />
          <path d="M-17-38c5-5 11-3 12 2 1 5-5 8-9 5-4-2-6-4-3-7Zm35 8c5-4 10-1 10 3s-5 7-9 4c-4-2-4-5-1-7ZM-4-9c5-4 11-1 10 4-1 5-7 6-11 3-4-2-3-5 1-7Z" fill="#b9403e" stroke="#963b39" strokeWidth="2" />
          <circle cx="-34" cy="-21" r="3" fill="#f7edca" /><circle cx="5" cy="-28" r="3" fill="#f7edca" /><circle cx="-20" cy="4" r="3" fill="#f7edca" />
          <path d="m-28-26 5-5m31 7 5-6m-26 38 5-7m19 7 5-8" stroke="#5e9655" strokeWidth="3.5" strokeLinecap="round" />
          <path d="M-49-38Q-1-59 48-36" fill="none" stroke="#ffe1a0" strokeWidth="6" strokeLinecap="round" />
        </g></g>
      </g>

      <g transform="translate(463 204)" filter="url(#foodShadow)">
        <g transform="scale(.47)"><g className="sa-food-counter sa-food-item sa-food-burger">
          <path d="M-54-7c0-33 23-53 54-53s54 20 54 53c-29 11-79 11-108 0Z" fill="url(#foodBun)" stroke="#ad6938" strokeWidth="3.5" />
          <ellipse cx="-23" cy="-39" rx="3" ry="2" fill="#fff1c6" /><ellipse cx="-3" cy="-48" rx="3" ry="2" fill="#fff1c6" /><ellipse cx="19" cy="-43" rx="3" ry="2" fill="#fff1c6" /><ellipse cx="34" cy="-29" rx="3" ry="2" fill="#fff1c6" /><ellipse cx="-37" cy="-25" rx="3" ry="2" fill="#fff1c6" />
          <path d="M-55-2c15-9 26 5 42 1 16-4 26-8 37-1 9 6 19-2 31-3l-4 15c-10 8-18 0-28 1-13 1-24 11-40 6-13-4-24 0-39 4Z" fill="url(#foodGreen)" stroke="#4d8951" strokeWidth="2.5" strokeLinejoin="round" />
          <path d="m-50 12 18 2 8 13-17-3Zm34 0 18 1 8 14-20-2Zm40 0 18-2 7 13-18 3Z" fill="url(#foodCheese)" stroke="#d79d34" strokeWidth="2" strokeLinejoin="round" />
          <path d="M-51 20c28-8 74-8 102 0l-7 14c-22 7-65 7-87 0Z" fill="url(#foodTomato)" stroke="#bd4940" strokeWidth="2.5" />
          <path d="M-48 37c27-9 68-9 96 0l-3 10c-24 10-66 10-90 0Z" fill="url(#foodMeat)" stroke="#633a32" strokeWidth="3" />
          <path d="M-52 47c33-8 71-8 104 0 0 18-19 28-52 28s-52-10-52-28Z" fill="url(#foodBun)" stroke="#ad6938" strokeWidth="3.5" />
          <path d="M-36 58c20 6 52 6 72 0" fill="none" stroke="#ffd992" strokeWidth="3" strokeLinecap="round" />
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
          <ellipse cy="29" rx="69" ry="18" fill="#fbfdff" stroke="#789bb9" strokeWidth="3.5" />
          <path d="M-55 22c4-16 13-28 30-40 22-16 48-20 65-7 15 11 19 32 11 51-25 17-79 18-106-4Z" fill="url(#foodBun)" stroke="#ad6938" strokeWidth="3.5" strokeLinejoin="round" />
          <path d="M-42 11c10-17 27-30 48-34 17-3 31 2 39 13M-38 19c22-12 48-16 71-8" fill="none" stroke="#ffe8ae" strokeWidth="4" strokeLinecap="round" />
          <path d="M-29-9c15-12 31-16 47-13" fill="none" stroke="#d99545" strokeWidth="3" strokeLinecap="round" opacity=".7" />
          <ellipse cx="-37" cy="27" rx="15" ry="8" fill="#d9774c" stroke="#a95438" strokeWidth="2.5" /><ellipse cx="35" cy="27" rx="15" ry="8" fill="#81a957" stroke="#557b42" strokeWidth="2.5" />
          <path d="M-46 26c6-4 11-4 17 0m19 1c6-4 11-4 17 0" fill="none" stroke="#f0bc83" strokeWidth="2" strokeLinecap="round" />
        </g></g>
      </g>

      <g transform="translate(320 400)" filter="url(#foodShadow)">
        <g transform="scale(.48)"><g className="sa-food-counter sa-food-item sa-food-noodles">
          <path d="M-61-5c0 43 25 66 61 66S61 38 61-5Z" fill="url(#foodBowl)" stroke="#789bb9" strokeWidth="3.5" />
          <path d="M-52 28Q0 43 52 28M-42 46Q0 58 42 46" fill="none" stroke="#9fc3df" strokeWidth="3" strokeLinecap="round" />
          <ellipse cy="-5" rx="62" ry="21" fill="#fffaf0" stroke="#789bb9" strokeWidth="3.5" />
          <path d="M-48-7c10-15 17 15 29-4s17 20 30 0 17 9 28-2M-43-13c11 21 18-16 30 4s17-15 29 4 17-12 27 2M-24-16c10-12 12 24 24 4s14 14 25-1" fill="none" stroke="#e5ae45" strokeWidth="4.5" strokeLinecap="round" />
          <path d="M-42-5c12-8 19 14 29 2m18-12c12 10 18 3 28-3" fill="none" stroke="#f7d16f" strokeWidth="3" strokeLinecap="round" />
          <circle cx="-34" cy="-15" r="6" fill="#73a85e" stroke="#548449" strokeWidth="2" /><circle cx="29" cy="-17" r="6" fill="#df6650" stroke="#b64a3f" strokeWidth="2" />
          <path d="m-35-16 5 2m25 8 5-3m23-9 4 3" stroke="#dff0a1" strokeWidth="2" strokeLinecap="round" />
        </g></g>
      </g>

      <g transform="translate(232 371)" filter="url(#foodShadow)">
        <g transform="scale(.52)"><g className="sa-food-counter sa-food-item sa-food-wrap">
          <path d="M-49-42 31-49c15-1 23 11 17 25L11 43c-7 14-22 16-31 3l-39-62c-8-13-4-24 10-26Z" fill="url(#foodBun)" stroke="#a96d39" strokeWidth="3.5" strokeLinejoin="round" />
          <path d="m-40-32 67-7-13 27-34 4Z" fill="url(#foodGreen)" stroke="#4c854d" strokeWidth="2.5" strokeLinejoin="round" />
          <path d="m-35-15 53-7-14 24-31 6Z" fill="url(#foodTomato)" stroke="#ba4840" strokeWidth="2.5" strokeLinejoin="round" />
          <path d="m-27 1 44-8-13 25-25 8Z" fill="url(#foodCheese)" stroke="#d39b34" strokeWidth="2" strokeLinejoin="round" />
          <path d="m-18 22 30-9-6 26c-6 9-16 10-22 1l-7-12Z" fill="url(#foodMeat)" stroke="#653b31" strokeWidth="2.5" strokeLinejoin="round" />
          <path d="m-39-35 6-5m15 5 5-6m18 3 5-6m17 3 5-6" stroke="#fff0c5" strokeWidth="3" strokeLinecap="round" />
        </g></g>
      </g>

      <g transform="translate(177 296)" filter="url(#foodShadow)">
        <g transform="scale(.58)"><g className="sa-food-counter sa-food-item sa-food-donut">
          <path d="M0-45c27 0 49 18 49 44S27 44 0 44-49 25-49-1-27-45 0-45Z" fill="url(#foodBun)" stroke="#a96836" strokeWidth="3.5" />
          <path d="M0-22c13 0 22 8 22 21S13 21 0 21-22 12-22-1-13-22 0-22Z" fill="#d9a45e" stroke="#a96836" strokeWidth="2.5" />
          <path d="M-41-9c7-21 43-31 67-15 12 8 18 21 12 31-6-7-13-8-20-4-8 5-15 4-22-1-8-5-15-5-21 1-7 6-13 5-19 1-2-4-1-8 3-13Z" fill="url(#foodPink)" stroke="#d95d8c" strokeWidth="2.5" strokeLinejoin="round" />
          <path d="m-29-21 9 5m13-14 4 7m17 0 8 5m11 9 8 2m-44 17 7-3m26 5 7-4m-17-31-4 6" stroke="#fff9e8" strokeWidth="4" strokeLinecap="round" />
          <path d="m-8-24 3 5m26 7 2 5m-39 20 3 5m32 6 3 4" stroke="#83a9d4" strokeWidth="3" strokeLinecap="round" />
        </g></g>
      </g>

      <g transform="translate(177 204)" filter="url(#foodShadow)">
        <g transform="scale(.52)"><g className="sa-food-counter sa-food-item sa-food-sandwich">
          <path d="m-53 21 13-67c2-11 13-16 22-9l68 45c10 7 9 18-1 25-25 16-65 28-91 25-9-1-13-8-11-19Z" fill="url(#foodBun)" stroke="#a96d39" strokeWidth="3.5" strokeLinejoin="round" />
          <path d="m-39 12 10-43 57 39c-19 9-43 13-67 10Z" fill="#fff0c2" stroke="#d5a35c" strokeWidth="2.5" strokeLinejoin="round" />
          <path d="m-35-10 10-24 54 37-11 9Z" fill="url(#foodGreen)" stroke="#4c854d" strokeWidth="2" strokeLinejoin="round" />
          <path d="m-28 3 8-20 43 28c-15 6-31 8-49 7Z" fill="url(#foodTomato)" stroke="#b74740" strokeWidth="2" strokeLinejoin="round" />
          <path d="m-37 21 5-16 48 14c-17 6-35 8-53 3Z" fill="url(#foodMeat)" stroke="#633a32" strokeWidth="2.5" strokeLinejoin="round" />
          <path d="M-35-3 6 24" fill="none" stroke="#fff7db" strokeWidth="3" strokeLinecap="round" />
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
