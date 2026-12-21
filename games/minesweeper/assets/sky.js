// Static pixel art, drawn at a low resolution so it stays crisp at any viewport.
(() => {
  const canvas = document.querySelector('#sky');
  const ctx = canvas.getContext('2d');
  const pixel = (color, x, y, w = 1, h = 1) => {
    ctx.fillStyle = color;
    ctx.fillRect(Math.round(x), Math.round(y), w, h);
  };

  function planet(cx, cy, r) {
    const colors = ['#fff2b1', '#ffd484', '#ffad77', '#f88372', '#d85a82', '#a64889', '#603978'];
    for (let y = -r; y <= r; y++) {
      for (let x = -2 * r; x <= 2 * r; x++) {
        const u = (x * 0.94 - y * 0.34) / r;
        const v = (y * 0.94 + x * 0.34) / r;
        const d = u * u + v * v;
        const ring = u * u + 22 * v * v;
        let color;
        if (d < 1) {
          const band = v - 0.12 * (1 - d);
          const shade = Math.hypot(u + 0.27, v + 0.37);
          let i = band < -0.55 ? 1 : band < -0.39 || (band > -0.25 && band < -0.18) ? 3 : 2;
          if (shade > 0.88) i += 2;
          if (shade > 1.16) i++;
          if (d > 0.88 && shade < 0.8) i = 0;
          color = colors[i];
        }
        if ((d >= 1 || v > 0) && ring > 1.65 && ring < 3.8) {
          if (ring < 2.9) color = v > 0 ? '#ffdeb0' : '#be7a9c';
          else if (ring > 3.35) color = '#f49698';
        }
        if (color) pixel(color, cx + x, cy + y);
      }
    }
  }

  const suit = {
    '#': '#0a1036', W: '#fffafa', L: '#ccd9ff', B: '#8396dc', D: '#4b579a',
    V: '#21366a', C: '#49b9ed', A: '#93f6ff', O: '#ff8b56', R: '#d0495f'
  };
  const astronaut = [
    '           #######',
    '         ##WWWWWWW##',
    '        #WWWWWWWWWWW#',
    '       #WWWWL#######W#',
    '      #WWWLL#VVVVVVV##',
    '      #WWLL#CCCAAAACCV#',
    '     ##WLL#CAWWACCWWCV#',
    '    #LL#LL#CWACCCVVVCV#',
    '    #WB#LL#AACCVVVVVVV#',
    '    #BB#BL#CCVVVV##VVV#',
    '     ##BBLB#VVV######V#',
    '    ##LLBBLB#VVVVVVVV#   ###',
    '   #WL#LBBBBL########   #WW#',
    '   #WL##LLLLLLLLLLB#   #WWLL#',
    '  #LLD##BBBBBBBBBB##  #WWLLB#',
    '  #BBD#L#OOOOOOORR#W##ROLLB#',
    '  #BB#WWW#LLLLLLW#LWW#BRBB#',
    '  #B#WWWLL#WDDDDDW#LLLBB##',
    '  ##WWWLLL#WDCLODW#BBB##',
    '  #LRRLB#B#WDDDDDW####',
    '  #WWBR#BL#LLLLLLB#',
    '  #WLLB#BB#VVVVVVV#',
    '   ####LLL#BBBLLLW#',
    '     #BBWLLL##BBWWL#',
    '    #LROBLB#  #WWWL#',
    '    #WWRRB#   #LLLB#',
    '   #LWLB##    #ORRR#',
    '   #DDB#      #WWWWL#',
    '    ###       #DBBBB#',
    '               #####'
  ];

  function draw() {
    const small = canvas.clientWidth <= 720;
    const scale = small ? 2 : Math.max(2.5, canvas.clientWidth / 500);
    const w = canvas.width = Math.round(canvas.clientWidth / scale);
    const h = canvas.height = Math.round(canvas.clientHeight / scale);
    // Keep the same constellations on resize, independent of the game's RNG.
    let seed = 53;
    const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    for (let i = 0; i < w * h / 360; i++) {
      const x = random() * w;
      const y = random() * h;
      const color = ['#7184df', '#4c599c', '#afc3ff', '#4e5ca1'][i % 4];
      if (i % 17 === 0) {
        pixel(color, x - 1, y, 3);
        pixel(color, x, y - 2, 1, 5);
        pixel('#fff7c1', x, y);
      } else pixel(color, x, y);
    }
    if (!small) {
      for (const [x, y] of [[0.21, 0.17], [0.92, 0.48], [0.08, 0.62]]) {
        for (let i = 0; i < 16; i++) {
          ctx.globalAlpha = 1 - i / 16;
          pixel('#9ebaff', w * x + i * 2, h * y - i, 2);
        }
        ctx.globalAlpha = 1;
      }
    }
    planet(w * (small ? 0.87 : 0.81), small ? 54 : h * 0.29, small ? 11 : Math.round(Math.min(w * 0.058, h * 0.105)));
    ctx.save();
    ctx.translate(w * (small ? 0.13 : 0.18), small ? 54 : h * 0.39);
    if (small) ctx.scale(0.75, 0.75);
    astronaut.forEach((line, y) => [...line].forEach((key, x) => {
      if (suit[key]) pixel(suit[key], x - 15, y - 15);
    }));
    ctx.restore();

    // Successive ridges, lit from the horizon.
    const terrain = Math.min(86, h * 0.26);
    function ridge(base, height, shade, light, edge) {
      const offset = random() * 100;
      for (let x = 0; x < w; x++) {
        const t = offset + x / w;
        const peak = Math.abs(Math.sin(12 * t) + 0.35 * Math.sin(33 * t) + 0.12 * Math.sin(75 * t));
        const y = h - (base + peak * height) * terrain + random() * 1.6;
        pixel(shade, x, y, 1, h);
        if ((x < w / 2) === (Math.sin(24 * t) > 0)) {
          pixel(light, x, y, 1, Math.round(terrain * height * (0.25 + random() * 0.3)));
        }
        pixel(edge, x, y);
      }
    }
    ridge(0.32, 0.36, '#403779', '#524893', '#8371c5');
    ridge(0.17, 0.29, '#22255c', '#313472', '#5c56ad');
    ridge(0.05, 0.14, '#10163c', '#1c2355', '#3e438c');
  }
  draw();
  window.addEventListener('resize', draw);
})();
