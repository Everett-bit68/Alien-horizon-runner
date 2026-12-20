const canvas = document.getElementById("game-canvas");
const ctx = canvas.getContext("2d");
const distanceEl = document.getElementById("distance-value");
const shardsEl = document.getElementById("shards-value");
const bestEl = document.getElementById("best-value");
const statusTextEl = document.getElementById("status-text");
const overlayEl = document.getElementById("overlay");
const overlayTitleEl = document.getElementById("overlay-title");
const overlayTextEl = document.getElementById("overlay-text");
const startBtn = document.getElementById("start-btn");
const pauseBtn = document.getElementById("pause-btn");
const restartBtn = document.getElementById("restart-btn");
const STORAGE_KEY = "alien_horizon_runner_best_m";
const GROUND_Y = 382;
const GRAVITY = 2250;
const JUMP_VELOCITY = -760;
const DOUBLE_JUMP_VELOCITY = -690;
const state = {
    mode: "title",
    distance: 0,
    shards: 0,
    bestDistance: Number(localStorage.getItem(STORAGE_KEY)||0),
    speed: 360,
    eclipseX: 90,
    spawnTimer: 1.1,
    shardTimer: 1.6,
    lastTime: 0,
    groundoffset: 0,
    farRidgeoffset: 0,
    nearRidgeoffset: 0,
    shakeTime: 0,
    shakeIntensity: 0,
};
const player = {
    x: 230,
    y: GROUND_Y,
    width: 34,
    standHeight: 54,
    duckHeight: 30,
    height: 54,
    vy: 0,
    jumpsUsed: 0,
    maxJumps: 2,
    isDucking: false,
    runCycle: 0,
};
const muteBtn = document.getElementById("mute-btn");
const MUTE_STORAGE_KEY = "alien_horizon_runner_muted";
const SOUND_FX = {
    ctx: null,
    muted: localStorage.getItem(MUTE_STORAGE_KEY) === "1",
    ensureContext(){
        if (this.muted) return null;
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return null;
        if (!this.ctx){
            this.ctx = new AudioCtx();
        }
        if (this.ctx.state === "suspended"){
            this.ctx.resume().catch(()=>{});
        }
        return this.ctx;
    },
    toggleMute(){
        this.muted = !this.muted;
        localStorage.setItem(MUTE_STORAGE_KEY, this.muted ? "1" :"0");
        this.updateButton();
        if (!this.muted){
            this.ensureContext();
            this.playTone(520,680,0.08,"triangle",0.08);
        }
    },
    updateButton(){
        if (!muteBtn) return;
        muteBtn.textContent = this.muted ? "Unmute" : "Mute";
        muteBtn.setAttribute("aria-pressed",String(this.muted));
    },
    playTone(startFreq,endFreq,duration,type = "sine", peakGain = 0.1, delay = 0){
        const ctx = this.ensureContext();
        if (!ctx) return;
        const now = ctx.currentTime + delay;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(startFreq,now);
        if (endFreq !== startFreq){
            osc.frequency.exponentialRampToValueAtTime(Math.max(20,endFreq),now + duration);
        }
        gain.gain.setValueAtTime(0.0001,now);
        gain.gain.linearRampToValueAtTime(peakGain, now + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + duration + 0.02);
    },
    playJump(isDouble = false){
        if (isDouble){
            this.playTone(360,760,0.14,"triangle",0.12);
            this.playTone(540,980,0.11,"sine",0.07,0.04);
        } else {
            this.playTone(240,520,0.13,"sine",0.12);
        }
    },
    playFastFall(){
        this.playTone(310,130,0.11,"sawtooth",0.06);
    },
    playShard(){
        this.playTone(740,1120,0.11,"sine",0.11);
        this.playTone(1120,1480,0.14,"triangle",0.09,0.06);
    },
    playGameOver(){
        const ctx = this.ensureContext();
        if (!ctx) return;
        this.playTone(220,68,0.35,"sawtooth",0.14);
        const bufferSize = Math.floor(ctx.sampleRate * 0.22);
        const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i< bufferSize; i++){
            data[i] = (Math.random()*2-1)*(1-i / bufferSize);
        }
        const noise = ctx.createBufferSource();
        noise.buffer = buffer;
        const filter = ctx.createBiquadFilter();
        filter.type = "lowpass";
        filter.frequency.setValueAtTime(900, ctx.currentTime);
        filter.frequency.exponentialRampToValueAtTime(160,ctx.currentTime + 0.2);
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.14, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.2);
        noise.connect(filter);
        filter.connect(gain);
        gain.connect(ctx.destination);
        noise.start();
    },
    playSectorShift(){
        this.playTone(392,523.25,0.2,"triangle",0.1,0);
        this.playTone(523.25,659.25,0.2,"sine",0.1,0.1);
        this.playTone(659.25,784,0.3,"triangle",0.05,0.15);
    },
};
const fxBtn = document.getElementById("fx-btn");
const FX_STORAGE_KEY = "alien_horizon_runner_fx_enabled";
const overlayKickerEl = document.querySelector(".overlay-kicker");
const overlayTelemetryEl = document.getElementById("overlay-telemetry");
const telemetryDistanceEl = document.getElementById("telemetry-distance");
const telemetryShardsEl = document.getElementById("telemetry-shards");
const telemetryBestEl = document.getElementById("telemetry-best");
const telemetrySectorEl = document.getElementById("telemetry-sector");
const subtitleEl = document.querySelector(".subtitle");
const SECTORS = [
    {
    code: "SEC 01",
    name: "Twilight Salt Flats",
    minDistance: 0,
    skyStops: [
        [0, "#070d1f"],
        [0.5,"#132347"],
        [1, "#26335e"],
    ],
    farRidge: "#152242",
    nearRidge: "#101a33",
    groundFill: "#0e172a",
    groundStroke: "#5ce1e6",
    groundTick: "rgba(92,225,230,0.2)",
    statusStart: "Outrunning the eclipse across the salt flats...",
    },
    {
        code: "SEC 02",
        name: "Biolume Canyon",
        minDistance: 1000,
        skyStops: [
            [0, "#04161b"],
            [0.5,"#0b363d"],
            [1, "#165b59"],
        ],
        farRidge: "#0d2f36",
        nearRidge: "#082229",
        groundFill: "#071a20",
        groundStroke: "#34f5c5",
        groundTick: "rgba(52,245,197,0.25)",
        statusStart: "Entering Biolume Canyon - watch the drone altitude shifts...",
    },
];
let obstacles = [];
let shards = [];
let particles = [];
function updateBestDisplay(){
    bestEl.textContent = `${Math.floor(state.bestDistance)} m`;
}
function updateHud(){
    distanceEl.textContent = `${Math.floor(state.distance)} m`;
    shardsEl.textContent = `${state.shards}`;
    updateBestDisplay();
}
function showOverlay(title,text,buttonLabel, options = {}){
    overlayTitleEl.textContent = title;
    overlayTextEl.textContent = text;
    startBtn.textContent = buttonLabel;
    if (overlayKickerEl){
        const kickerText = options.kicker || "OUTRUN THE ECLIPSE";
        overlayKickerEl.textContent = kickerText;
        overlayKickerEl.classList.toggle("is-new-best",Boolean(options.isNewBest));
    }
    if (overlayTelemetryEl){
        const showTelemetry = Boolean(options.telemetry);
        overlayTelemetryEl.classList.toggle("hidden", !showTelemetry);
        if (showTelemetry){
            telemetryDistanceEl.textContent = `${options.telemetry.distance} m`;
            telemetryShardsEl.textContent = `${options.telemetry.shards}`;
            telemetryBestEl.textContent = `${options.telemetry.best} m`;
            telemetrySectorEl.textContent = options.telemetry.sector;
        }
    }
    overlayEl.classList.remove("hidden");
}
function hideOverlay(){
    overlayEl.classList.add("hidden");
}
function resetRun(){
    state.distance = 0;
    state.shards = 0;
    state.speed = 360;
    state.eclipseX = 95;
    state.spawnTimer = 1;
    state.shardTimer = 1.35;
    player.y = GROUND_Y;
    player.vy = 0;
    player.jumpsUsed = 0;
    player.isDucking = false;
    player.height = player.standHeight;
    player.runCycle = 0;
    state.shakeTime = 0;
    state.shakeIntensity = 0;
    state.currentSectorCode = SECTORS[0].code;
    state.bestSector = SECTORS[0].code;
    state.sectorBannerTimer = 0;
    state.sectorBannerText = "";
    syncSectorProgression(false);
    particles = [];
    obstacles = [];
    shards = [];
    pauseBtn.textContent = "Pause";
    statusTextEl.textContent = "Outrunning the eclipse across the salt flats...";
    updateHud();
}
function startGame(){
    SOUND_FX.ensureContext();
    resetRun();
    state.mode = "playing";
    hideOverlay();
}
function togglePause(){
    if (state.mode === "playing"){
        state.mode = "paused";
        pauseBtn.textContent = "Resume";
        statusTextEl.textContent = "Run paused";
        showOverlay(
            "RUN PAUSED",
            "Catch your breath. Press Resume or P to continue across the alien horizon",
            "Resume Run"
        );
    } else if (state.mode === "paused"){
        state.mode = "playing";
        pauseBtn.textContent = "Pause";
        statusTextEl.textContent = "Outrunning the eclipse across the salt flats...";
        hideOverlay();
    }
}
function triggerGameOver(reason){
    state.mode = "gameover";
    const finalDist = Math.floor(state.distance);
    const isNewBest = finalDist > state.bestDistance && finalDist > 0;
    if (isNewBest){
        state.bestDistance = finalDist;
        localStorage.setItem(STORAGE_KEY, String(finalDist));
    }
    updateHud();
    statusTextEl.textContent = reason;
    showOverlay(
        "SIGNAL LOST",
        `${reason} You covered ${finalDist} m and gathered ${state.shards} solar shards`,
        "Run Again",
        {
            kicker: isNewBest ? "NEW PERSONAL BEST" : "RUN TELEMETRY",
            isNewBest,
            telemetry:{
                distance: finalDist,
                shards: state.shards,
                best: Math.floor(state.bestDistance),
                sector: state.bestSector || "SEC 01",
            },
        }
    );
    SOUND_FX.playGameOver();
    triggerShake(10,0.3);
    spawnParticles(player.x,player.y - player.height * 0.5, "#ff5d8f",16,180);
}
function jump(){
    if (state.mode !== "playing") return;
    if (player.jumpsUsed >= player.maxJumps) return;
    const isDouble = player.jumpsUsed === 1;
    if (isDouble){
        spawnParticles(player.x,player.y - 6, "#5ce1e6",8,95);
    }
    setDucking(false);
    player.vy = player.jumpsUsed === 0 ? JUMP_VELOCITY : DOUBLE_JUMP_VELOCITY;
    player.jumpsUsed += 1;
    SOUND_FX.playJump(isDouble);
}
function setDucking(active){
    if (state.mode !== "playing") return;
    if (active && player.isDucking) return;
    player.isDucking = active;
    if (active){
        player.height = player.duckHeight;
        if (player.y < GROUND_Y){
            player.vy = Math.max(player.vy, 620);
            SOUND_FX.playFastFall();
        }
    } else{
        player.height = player.standHeight;
    }
}
function spawnObstacle(){
    const isHighDrone = state.distance > 180 && Math.random() < 0.34;
    if (isHighDrone){
        obstacles.push({
            type: "drone",
            x: canvas.width + 40,
            y: GROUND_Y - 40,
            width: 48,
            height: 24,
        });
    } else {
        const tall = Math.random() < 0.42;
        const width = tall ? 30 : 38;
        const height = tall ? 66 : 42;
        obstacles.push({
            type: "crystal",
            x: canvas.width + 40,
            y: GROUND_Y,
            width,
            height,
        });
    }
}
function spawnShard(){
    const heights = [GROUND_Y - 34, GROUND_Y - 88, GROUND_Y - 135];
    const y = heights[Math.floor(Math.random() * heights.length)];
    shards.push({
        x: canvas.width + 30,
        y,
        radius: 11,
        pulse: Math.random() * Math.PI * 2,
    });
}
function rectsOverlap(a,b){
    return(
        a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y
    );
}
function update(dt){
    if (state.mode !== "playing") return;
    state.speed = Math.min(720,360 + state.distance * 0.14);
    state.distance += (state.speed * dt) / 14;
    syncSectorProgression(true);
    state.groundoffset = (state.groundoffset + state.speed * dt) % 64;
    state.farRidgeoffset = (state.farRidgeoffset + state.speed * 0.16 * dt) % canvas.width;
    state.nearRidgeoffset = (state.nearRidgeoffset + state.speed * 0.38 * dt) % canvas.width;
    const eclipseAdvanceRate = 11 + Math.min(14,state.distance * 0.006);
    state.eclipseX += eclipseAdvanceRate * dt;
    if (player.y < GROUND_Y || player.vy < 0){
        player.vy += GRAVITY * dt;
        player.y += player.vy * dt;
        if (player.y >= GROUND_Y){
            player.y = GROUND_Y;
            player.vy = 0;
            player.jumpsUsed = 0;
            spawnParticles(player.x,GROUND_Y, "rgba(147,167,203,0.9)",6,80);
        }
    } else{
        player.runCycle += dt * (state.speed * 0.035);
    }
    state.spawnTimer -= dt;
    if (state.spawnTimer <= 0){
        spawnObstacle();
        const minGap = Math.max(0.72,1.35 - state.distance * 0.00035);
        state.spawnTimer = minGap + Math.random() * 0.65;
    }
    state.shardTimer -= dt;
    if (state.shardTimer <=0){
        spawnShard();
        state.shardTimer = 1.15 + Math.random() * 1.1;
    }
    const playerBox ={
        x: player.x - player.width * 0.5 + 4,
        y: player.y - player.height + 4,
        width: player.width - 8,
        height: player.height - 6,
    };
    for (let i = obstacles.length - 1; i>=0;i--){
        const obs = obstacles[i];
        obs.x -= state.speed * dt;
        const obsBox = {
            x: obs.x + 4,
            y: obs.y - obs.height + 4,
            width: obs.width - 8,
            height: obs.height - 6,
        };
        if (rectsOverlap(playerBox, obsBox)){
            triggerGameOver(
                obs.type === "drone" ? "Clipped by a patrol drone!" : "Shattered against an alien crystal spire!"
            );
            return;
        }
        if (obs.x + obs.width < -40){
            obstacles.splice(i,1);
        }
    }
    for (let i = shards.length-1; i >=0;i--){
        const shard = shards[i];
        shard.x -=state.speed * dt;
        shard.pulse += dt * 6;
        const shardBox = {
            x: shard.x - shard.radius,
            y: shard.y - shard.radius,
            width: shard.radius * 2,
            height: shard.radius * 2,
        };
        if (rectsOverlap(playerBox,shardBox)){
            state.shards +=1;
            state.distance +=12;
            state.eclipseX = Math.max(42,state.eclipseX-42);
            SOUND_FX.playShard();
            spawnParticles(shard.x, shard.y, "#ffd166",12,150);
            triggerShake(3.5,0.1);
            shards.splice(i,1);
            continue;
        }
        if (shard.x < -30){
            shards.splice(i,1);
        }
    }
    if (state.eclipseX >= player.x - player.width * 0.45){
        triggerGameOver("Swallowed by the advancing eclipse shadow!");
        return;
    }
    updateHud();
}
function drawSky(){
    const sector = getSectorForDistance(state.distance);
    const skyGrad = ctx.createLinearGradient(0,0,0,GROUND_Y);
    for (const [stop,color] of sector.skyStops){
        skyGrad.addColorStop(stop,color);
    }
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0,0,canvas.width,GROUND_Y);
}
function drawRidgeLayer(offset,baseY,amplitude,color){
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, GROUND_Y);
    for (let x = -64; x<= canvas.width + 64; x += 64){
        const worldX = x + offset;
        const peak = Math.sin(worldX * 0.008) * amplitude + Math.cos(worldX * 0.02) * (amplitude * 0.45);
        ctx.lineTo(x, baseY - Math.abs(peak));
    }
    ctx.lineTo(canvas.width, GROUND_Y);
    ctx.closePath();
    ctx.fill();
}
function drawGround(){
    const sector = getSectorForDistance(state.distance);
    ctx.fillStyle = sector.groundFill;
    ctx.fillRect(0, GROUND_Y, canvas.width,canvas.height - GROUND_Y);
    ctx.strokeStyle = sector.groundStroke;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(0, GROUND_Y);
    ctx.lineTo(canvas.width, GROUND_Y);
    ctx.stroke();
    ctx.strokeStyle = sector.groundTick;
    ctx.lineWidth = 2;
    for (let x = -state.groundoffset; x < canvas.width; x += 64){
        ctx.beginPath();
        ctx.moveTo(x, GROUND_Y + 12);
        ctx.lineTo(x - 18, GROUND_Y + 34);
        ctx.stroke();
    }
}
function drawObstacles(){
    for (const obs of obstacles){
        if (obs.type === "crystal"){
            const grad = ctx.createLinearGradient(obs.x,obs.y - obs.height, obs.x, obs.y);
            grad.addColorStop(0,"#ff7aa2");
            grad.addColorStop(1,"#9d174d");
            ctx.fillStyle = grad;
            ctx.beginPath();
            ctx.moveTo(obs.x, obs.y);
            ctx.lineTo(obs.x + obs.width*0.5,obs.y - obs.height);
            ctx.lineTo(obs.x + obs.width, obs.y);
            ctx.closePath();
            ctx.fill();
            ctx.strokeStyle = "#fbcfe8";
            ctx.lineWidth = 1.5;
            ctx.stroke();
        } else{
            const topY = obs.y - obs.height;
            ctx.fillStyle = "#f97316";
            ctx.beginPath();
            ctx.roundRect(obs.x,topY,obs.width,obs.height,8);
            ctx.fill();
            ctx.fillStyle="#fef08a";
            ctx.fillRect(obs.x+8,topY +8, obs.width - 16,6);
        }
    }
}
function drawShards(){
    for (const shard of shards){
        const r = shard.radius + Math.sin(shard.pulse) * 1.8;
        ctx.save();
        ctx.translate(shard.x, shard.y);
        ctx.fillStyle = "rgba(255,209,102,0.2)";
        ctx.beginPath();
        ctx.arc(0,0, r*1.7,0,Math.PI*2);
        ctx.fill();
        ctx.fillStyle = "#ffd166";
        ctx.beginPath();
        ctx.moveTo(0,-r);
        ctx.lineTo(r * 0.8,0);
        ctx.lineTo(0,r);
        ctx.lineTo(-r * 0.8,0);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
    }
}
function drawPlayer(){
    const left = player.x - player.width * 0.5;
    const top = player.y - player.height;
    ctx.fillStyle = "rgba(92,225,230,0.35)";
    ctx.beginPath();
    ctx.moveTo(left,top+player.height * 0.45);
    ctx.lineTo(left - 22 - Math.random()*10, top + player.height * 0.55);
    ctx.lineTo(left, top + player.height * 0.75);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#e2e8f0";
    ctx.beginPath();
    ctx.roundRect(left,top,player.width,player.height - 6,10);
    ctx.fill();
    ctx.fillStyle = "#38bdf8";
    const visorY = player.isDucking ? top + 6 : top + 10;
    ctx.beginPath();
    ctx.roundRect(left + player.width - 17, visorY, 14,11,4);
    ctx.fill();
    ctx.strokeStyle = "#94a3b8";
    ctx.lineWidth = 4;
    const stride = player.y >= GROUND_Y ? Math.sin(player.runCycle) * 6 : 4;
    ctx.beginPath();
    ctx.moveTo(player.x - 6, player.y - 7);
    ctx.lineTo(player.x - 6 - stride, player.y);
    ctx.moveTo(player.x + 6, player.y - 7);
    ctx.lineTo(player.x + 6 + stride, player.y);
    ctx.stroke();
}
function drawEclipseShadow(){
    const grad = ctx.createLinearGradient(0,0,state.eclipseX + 36,0);
    grad.addColorStop(0,"rgba(4,5,12,1)");
    grad.addColorStop(0.8,"rgba(18,9,36,0.9)");
    grad.addColorStop(1,"rgba(168,85,247,0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0,0,state.eclipseX + 36, GROUND_Y);
    ctx.strokeStyle = "rgba(216,180,254,0.65)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(state.eclipseX,0);
    ctx.lineTo(state.eclipseX, GROUND_Y);
    ctx.stroke();
}
function render(){
    ctx.save();
    const shakeActive = state.effectsEnabled && state.shakeTime > 0 && state.shakeIntensity >0;
    if (shakeActive){
        const dx = (Math.random()*2-1) * state.shakeIntensity;
        const dy = (Math.random()*2-1) * state.shakeIntensity;
        ctx.translate(dx,dy);
    }
    ctx.clearRect(-20,-20,canvas.width + 40, canvas.height + 40);
    const sector = getSectorForDistance(state.distance);
    drawSky();
    drawRidgeLayer(state.farRidgeoffset, GROUND_Y - 12, 54,sector.farRidge);
    drawRidgeLayer(state.nearRidgeoffset, GROUND_Y - 4, 34,sector.nearRidge);
    drawGround();
    drawShards();
    drawObstacles();
    drawPlayer();
    drawEclipseShadow();
    drawThreatWarnings();
    if (state.effectsEnabled){
        drawParticles();
        drawSectorBanner();
    }
    ctx.restore();
}
function drawThreatWarnings(){
    for (const obs of obstacles){
        const isTallCrystal = obs.type === "crystal" && obs.height >= 60;
        const isDrone = obs.type === "drone";
        if (!isTallCrystal && !isDrone) continue;
        if (obs.x > canvas.width - 150 && obs.x < canvas.width + 45){
            const urgency = 1-Math.max(0,(obs.x - (canvas.width - 150))/195);
            const pulse = 0.6 + Math.sin(performance.now()* 0.018) * 0.35;
            const alpha = Math.min(1, urgency * pulse * 1.25);
            const warnX = canvas.width - 28;
            const warnY = isDrone ? obs.y - obs.height * 0.5 : GROUND_Y - 24;
            const hintSymbol = isDrone ? "v" : "^";
            const fillColor = isDrone ? "rgba(249,115,22,0.3)" : "rgba(255,122,162,0.3)";
            const borderColor = isDrone ? "#fb923c" : "#ff7aa2";
            ctx.save();
            ctx.globalAlpha = alpha;
            ctx.strokeStyle = borderColor;
            ctx.lineWidth = 1.5;
            ctx.setLineDash([5,5]);
            ctx.beginPath();
            if (isDrone){
                ctx.moveTo(Math.min(obs.x, canvas.width - 46), warnY);
                ctx.lineTo(warnX + 14,warnY);
            } else {
                ctx.moveTo(Math.min(obs.x + obs.width * 0.5, canvas.width - 46), GROUND_Y - 2);
                ctx.lineTo(warnX + 14, GROUND_Y - 2);
            }
            ctx.stroke();
            ctx.setLineDash([]);
            ctx.fillStyle = fillColor;
            ctx.strokeStyle = borderColor;
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.roundRect(warnX - 15, warnY - 15, 30,30,8);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = "#eef4ff";
            ctx.font = "bold 15px sans-serif";
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillText(hintSymbol,warnX,warnY + 1);
            ctx.restore();
        }
    }
}
function triggerShake(intensity = 6, duration = 0.2){
    if (!state.effectsEnabled) return;
    state.shakeIntensity = Math.max(state.shakeIntensity, intensity);
    state.shakeTime = Math.max(state.shakeTime, duration);
}
function spawnParticles(x,y,color,count = 10, speedRange = 140){
    if (!state.effectsEnabled) return;
    for (let i = 0; i < count; i++){
        const angle = Math.random() * Math.PI * 2;
        const speed = 35 + Math.random() * speedRange;
        particles.push({
            x,
            y,
            vx: Math.cos(angle)*speed,
            vy: Math.sin(angle) * speed - 30,
            size: 2.5 + Math.random() * 3,
            color,
            life: 0.3 + Math.random() * 0.2,
            maxLife: 0.5,
        });
    }
}
function drawParticles(){
    for (const p of particles){
        const alpha = Math.max(0,p.life/p.maxLife);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x,p.y,p.size,0,Math.PI * 2);
        ctx.fill();
        ctx.restore();
    }
}
function updateEffects(dt){
    if (state.shakeTime > 0){
        state.shakeTime = Math.max(0, state.shakeTime - dt);
        if (state.shakeTime === 0) state.shakeIntensity = 0;
    }
    for (let i = particles.length - 1; i >=0; i--){
        const p = particles[i];
        p.life -=dt;
        if (p.life <=0){
            particles.splice(i,1);
            continue;
        }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vy += 420 * dt;
    }
    if (state.sectorBannerTimer >0){
        state.sectorBannerTimer = Math.max(0,state.sectorBannerTimer - dt);
    }
}
function loadInitialEffectsEnabled(){
    const saved = localStorage.getItem(FX_STORAGE_KEY);
    if (saved !== null) return saved === "1";
    return !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}
state.effectsEnabled = loadInitialEffectsEnabled();
function updateEffectsButton(){
    if (!fxBtn) return;
    fxBtn.textContent = state.effectsEnabled ? "FX : On" : "FX : OFF";
    fxBtn.setAttribute("aria-pressed", String(!state.effectsEnabled));
}
function toggleEffects(){
    state.effectsEnabled = !state.effectsEnabled;
    localStorage.setItem(FX_STORAGE_KEY, state.effectsEnabled ? "1" : "0");
    if (!state.effectsEnabled){
        state.shakeTime = 0;
        state.shakeIntensity = 0;
        particles = [];
    }
    updateEffectsButton();
}
function getSectorForDistance(distance){
    let active = SECTORS[0];
    for (const sector of SECTORS){
        if (distance >= sector.minDistance){
            active = sector;
        }
    }
    return active;
}
function applySectorHud(sector){
    if (subtitleEl){
        subtitleEl.textContent = `FAR, FAR AWAY // ${sector.code}`;
    }
}
function syncSectorProgression(playCue = false){
    const nextSector = getSectorForDistance(state.distance);
    const prevCode = state.currentSectorCode || SECTORS[0].code;
    state.currentSectorCode = nextSector.code;
    state.bestSector = nextSector.code;
    applySectorHud(nextSector);
    if (playCue && nextSector.code !== prevCode){
        statusTextEl.textContent = `${nextSector.code}: ${nextSector.name} online!`;
        state.sectorBannerText = `${nextSector.code} // ${nextSector.name.toUpperCase()}`;
        state.sectorBannerTimer = 2.4;
        if (typeof SOUND_FX.playSectorShift === "function"){
            SOUND_FX.playSectorShift();
        }
    }
}
function drawSectorBanner(){
    if (state.sectorBannerTimer <= 0 || !state.sectorBannerText) return;
    const alpha = Math.min(1, state.sectorBannerTimer / 0.6,1);
    ctx.save();
    ctx.globalAlpha = Math.max(0,Math.min(1,alpha));
    ctx.fillStyle = "rgba(7,15,28,0.8)";
    ctx.strokeStyle = "rgba(52,245,197,0.65)";
    ctx.lineWidth = 1.5;
    const w = 360;
    const h = 34;
    const x = (canvas.width - w) * 0.5;
    const y = 22;
    ctx.beginPath();
    ctx.roundRect(x,y,w,h,8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#eef4ff";
    ctx.font = "bold 13px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(state.sectorBannerText, canvas.width * 0.5, y + h * 0.5 + 0.5);
    ctx.restore();
}
function gameloop(timestamp){
    if (!state.lastTime) state.lastTime = timestamp;
    const dt = Math.min(0.05,(timestamp - state.lastTime)/1000);
    state.lastTime = timestamp;
    update(dt);
    updateEffects(dt);
    render();
    requestAnimationFrame(gameloop);
}
startBtn.addEventListener("click",()=>{
    if (state.mode === "paused"){
        togglePause();
    } else {
        startGame();
    }
});
pauseBtn.addEventListener("click", togglePause);
restartBtn.addEventListener("click", startGame);
canvas.addEventListener("pointerdown",()=>{
    if (state.mode === "playing"){
        jump();
    }
});
window.addEventListener("keydown", (e)=>{
    if (["Space", "ArrowUp","ArrowDown"].includes(e.code)){
        e.preventDefault();
    }
    if (e.code === "Space" || e.code=== "ArrowUp"|| e.code === "KeyW"){
        if (state.mode ==="title" || state.mode === "gameover"){
            startGame();
        } else if (state.mode === "playing"){
            jump();
        }
    } else if (e.code === "ArrowDown" || e.code === "KeyS"){
        setDucking(true);
    } else if (e.code === "KeyP"){
        togglePause();
    } else if (e.code === "KeyR"){
        startGame();
    } else if (e.code === "KeyM"){
        SOUND_FX.toggleMute();
    } else if (e.code === "KeyV"){
        toggleEffects();
    }
});
window.addEventListener("keyup", (e)=>{
    if (e.code === "ArrowDown"|| e.code === "KeyS"){
        setDucking(false);
    }
});
if (muteBtn){
    muteBtn.addEventListener("click",()=> SOUND_FX.toggleMute());
}
if (fxBtn){
    fxBtn.addEventListener("click",toggleEffects);
}
updateEffectsButton();
SOUND_FX.updateButton();
updateBestDisplay();
requestAnimationFrame(gameloop);