const STORAGE_KEY = "pixel-focus-farm";
const COINS_PER_MINUTE = 2;

const cropCatalog = [
  { id: "turnip", name: "防风萝卜", cost: 30, growMinutes: 5, reward: 60, desc: "新手友好，成熟很快。" },
  { id: "blueberry", name: "蓝莓", cost: 60, growMinutes: 10, reward: 110, desc: "产量稳定，适合持续经营。" },
  { id: "pumpkin", name: "南瓜", cost: 100, growMinutes: 15, reward: 180, desc: "高投入高回报的大作物。" },
];

const defaultState = {
  activePlayer: 0,
  lastActiveDate: todayKey(),
  timer: {
    selectedMinutes: 25,
    remainingSeconds: 25 * 60,
    isRunning: false,
    endsAt: null,
    startedAt: null,
  },
  players: [
    createPlayer("晨星"),
    createPlayer("小麦"),
  ],
  farmPlots: Array.from({ length: 8 }, (_, index) => ({
    id: index + 1,
    status: "empty",
    cropId: null,
    owner: null,
    plantedAt: null,
    readyAt: null,
  })),
  logs: [
    {
      id: Date.now(),
      title: "农场开张",
      detail: "开始第一轮学习吧，金币会变成你的第一批作物。",
      time: formatTimestamp(Date.now()),
    },
  ],
};

function createPlayer(name) {
  return {
    name,
    coins: 0,
    todayFocusMinutes: 0,
    totalFocusMinutes: 0,
    sessions: 0,
    planted: 0,
    harvested: 0,
    totalEarnedCoins: 0,
  };
}

const state = loadState();

const farmGrid = document.getElementById("farmGrid");
const shopList = document.getElementById("shopList");
const playerStats = document.getElementById("playerStats");
const activityLog = document.getElementById("activityLog");
const logCount = document.getElementById("logCount");
const focusMinutes = document.getElementById("focusMinutes");
const timerCountdown = document.getElementById("timerCountdown");
const timerReward = document.getElementById("timerReward");
const timerStatus = document.getElementById("timerStatus");
const startTimerBtn = document.getElementById("startTimerBtn");
const resetTimerBtn = document.getElementById("resetTimerBtn");
const todayFocus = document.getElementById("todayFocus");
const totalFocus = document.getElementById("totalFocus");
const totalPlanted = document.getElementById("totalPlanted");
const totalHarvested = document.getElementById("totalHarvested");
const todayFocusHero = document.getElementById("todayFocusHero");
const totalCoinsHero = document.getElementById("totalCoinsHero");
const playerCards = [...document.querySelectorAll(".player-card")];
const plotTemplate = document.getElementById("plotTemplate");

let timerInterval = null;

bootstrap();

function bootstrap() {
  ensureDailyReset();
  focusMinutes.value = String(state.timer.selectedMinutes);
  syncTimerFromState();
  bindEvents();
  renderAll();
  startTimerLoopIfNeeded();
  setInterval(updateCropGrowth, 1000);
}

function bindEvents() {
  playerCards.forEach((card) => {
    card.addEventListener("click", () => {
      state.activePlayer = Number(card.dataset.player);
      pushLog("切换角色", `当前由 ${currentPlayer().name} 接管农场。`);
      saveAndRender();
    });
  });

  focusMinutes.addEventListener("change", (event) => {
    const minutes = Number(event.target.value);
    state.timer.selectedMinutes = minutes;
    if (!state.timer.isRunning) {
      state.timer.remainingSeconds = minutes * 60;
    }
    saveAndRender();
  });

  startTimerBtn.addEventListener("click", toggleTimer);
  resetTimerBtn.addEventListener("click", resetTimer);
}

function renderAll() {
  renderFarm();
  renderShop();
  renderStats();
  renderLogs();
  renderTimer();
  renderPlayerCards();
}

function renderFarm() {
  farmGrid.innerHTML = "";

  state.farmPlots.forEach((plot) => {
    const button = plotTemplate.content.firstElementChild.cloneNode(true);
    const crop = cropCatalog.find((item) => item.id === plot.cropId);
    button.classList.add(plot.status);
    if (crop) button.classList.add(crop.id);
    button.setAttribute("aria-label", describePlot(plot, crop));

    button.addEventListener("click", () => handlePlotAction(plot.id));
    farmGrid.appendChild(button);
  });
}

function renderShop() {
  shopList.innerHTML = cropCatalog
    .map(
      (crop) => `
        <article class="seed-card">
          <h3>${crop.name}</h3>
          <p class="seed-meta">${crop.desc}</p>
          <p class="seed-meta">价格 ${crop.cost} G</p>
          <p class="seed-meta">成熟 ${crop.growMinutes} 分钟 / 收获 ${crop.reward} G</p>
          <button type="button" data-crop="${crop.id}">购买并种植</button>
        </article>
      `
    )
    .join("");

  [...shopList.querySelectorAll("button")].forEach((button) => {
    button.addEventListener("click", () => plantCrop(button.dataset.crop));
  });
}

function renderStats() {
  const totals = state.players.reduce(
    (acc, player) => {
      acc.todayFocus += player.todayFocusMinutes;
      acc.totalFocus += player.totalFocusMinutes;
      acc.planted += player.planted;
      acc.harvested += player.harvested;
      acc.coins += player.coins;
      return acc;
    },
    { todayFocus: 0, totalFocus: 0, planted: 0, harvested: 0, coins: 0 }
  );

  todayFocus.textContent = `${totals.todayFocus} 分钟`;
  totalFocus.textContent = `${totals.totalFocus} 分钟`;
  totalPlanted.textContent = `${totals.planted} 株`;
  totalHarvested.textContent = `${totals.harvested} 株`;
  todayFocusHero.textContent = `${totals.todayFocus} 分钟`;
  totalCoinsHero.textContent = `${totals.coins} G`;

  playerStats.innerHTML = state.players
    .map(
      (player, index) => `
        <article class="player-stat-card ${index === state.activePlayer ? "active" : ""}">
          <div>
            <h3>${player.name}</h3>
            <span>金币 ${player.coins} G / 已完成 ${player.sessions} 次专注</span>
          </div>
          <div>
            <strong>${player.totalFocusMinutes} 分钟</strong>
            <span>今日 ${player.todayFocusMinutes} 分钟 · 种植 ${player.planted} · 收获 ${player.harvested}</span>
          </div>
        </article>
      `
    )
    .join("");
}

function renderLogs() {
  logCount.textContent = `${state.logs.length} 条`;
  activityLog.innerHTML = state.logs
    .slice(0, 8)
    .map(
      (item) => `
        <li>
          <strong>${item.title}</strong>
          <span>${item.detail}</span>
          <span>${item.time}</span>
        </li>
      `
    )
    .join("");
}

function renderTimer() {
  timerCountdown.textContent = formatClock(state.timer.remainingSeconds);
  timerReward.textContent = `预计获得 ${state.timer.selectedMinutes * COINS_PER_MINUTE} G`;
  timerStatus.textContent = state.timer.isRunning
    ? `${currentPlayer().name} 正在专注中`
    : "准备开始";
  startTimerBtn.textContent = state.timer.isRunning ? "结束本轮" : "开始专注";
}

function renderPlayerCards() {
  playerCards.forEach((card, index) => {
    card.classList.toggle("active", index === state.activePlayer);
  });
}

function toggleTimer() {
  if (state.timer.isRunning) {
    completeFocusSession(true);
    return;
  }

  state.timer.isRunning = true;
  state.timer.startedAt = Date.now();
  state.timer.endsAt = Date.now() + state.timer.remainingSeconds * 1000;
  pushLog(
    "开始专注",
    `${currentPlayer().name} 开启 ${state.timer.selectedMinutes} 分钟番茄钟。`
  );
  startTimerLoopIfNeeded();
  saveAndRender();
}

function resetTimer() {
  state.timer.isRunning = false;
  state.timer.remainingSeconds = state.timer.selectedMinutes * 60;
  state.timer.endsAt = null;
  state.timer.startedAt = null;
  stopTimerLoop();
  pushLog("重置番茄钟", `已重置为 ${state.timer.selectedMinutes} 分钟。`);
  saveAndRender();
}

function startTimerLoopIfNeeded() {
  stopTimerLoop();

  if (!state.timer.isRunning) return;

  timerInterval = setInterval(() => {
    const seconds = Math.max(0, Math.round((state.timer.endsAt - Date.now()) / 1000));
    state.timer.remainingSeconds = seconds;
    renderTimer();

    if (seconds <= 0) {
      completeFocusSession(false);
    }
  }, 1000);
}

function stopTimerLoop() {
  if (timerInterval) {
    clearInterval(timerInterval);
    timerInterval = null;
  }
}

function completeFocusSession(isManual) {
  const player = currentPlayer();
  const plannedMinutes = state.timer.selectedMinutes;
  const minutesDone = isManual
    ? Math.max(1, Math.round((Date.now() - state.timer.startedAt) / 60000))
    : plannedMinutes;
  const earnedCoins = minutesDone * COINS_PER_MINUTE;

  player.todayFocusMinutes += minutesDone;
  player.totalFocusMinutes += minutesDone;
  player.sessions += 1;
  player.coins += earnedCoins;
  player.totalEarnedCoins += earnedCoins;

  state.timer.isRunning = false;
  state.timer.endsAt = null;
  state.timer.startedAt = null;
  state.timer.remainingSeconds = state.timer.selectedMinutes * 60;

  stopTimerLoop();
  pushLog(
    isManual ? "提前结算专注" : "完成专注",
    `${player.name} 累计专注 ${minutesDone} 分钟，获得 ${earnedCoins} G。`
  );
  saveAndRender();
}

function plantCrop(cropId) {
  const player = currentPlayer();
  const crop = cropCatalog.find((item) => item.id === cropId);
  const emptyPlot = state.farmPlots.find((plot) => plot.status === "empty");

  if (!crop) return;
  if (!emptyPlot) {
    pushLog("没有空地", "先收获成熟作物，才能继续播种。");
    renderLogs();
    return;
  }
  if (player.coins < crop.cost) {
    pushLog("金币不足", `${player.name} 还需要更多学习时长来购买 ${crop.name}。`);
    renderLogs();
    return;
  }

  const now = Date.now();
  player.coins -= crop.cost;
  player.planted += 1;

  emptyPlot.status = "seeded";
  emptyPlot.cropId = crop.id;
  emptyPlot.owner = state.activePlayer;
  emptyPlot.plantedAt = now;
  emptyPlot.readyAt = now + crop.growMinutes * 60 * 1000;

  pushLog("播种成功", `${player.name} 花费 ${crop.cost} G 种下了 ${crop.name}。`);
  saveAndRender();
}

function updateCropGrowth() {
  const now = Date.now();
  let changed = false;

  state.farmPlots.forEach((plot) => {
    if (!plot.cropId || !plot.readyAt) return;
    if (plot.status === "seeded" && now - plot.plantedAt > 30000) {
      plot.status = "growing";
      changed = true;
    }
    if (plot.status !== "ready" && now >= plot.readyAt) {
      plot.status = "ready";
      changed = true;
    }
  });

  if (changed) {
    saveState();
    renderFarm();
  }
}

function handlePlotAction(plotId) {
  const plot = state.farmPlots.find((item) => item.id === plotId);
  const crop = cropCatalog.find((item) => item.id === plot.cropId);

  if (!plot || plot.status === "empty") {
    pushLog("空地待种植", "从下方种子小店购买作物后会自动种在空地上。");
    renderLogs();
    return;
  }

  if (plot.status !== "ready" || !crop) {
    pushLog("作物成长中", `${crop ? crop.name : "作物"} 还没有成熟，再等等。`);
    renderLogs();
    return;
  }

  const owner = state.players[plot.owner ?? state.activePlayer];
  owner.coins += crop.reward;
  owner.harvested += 1;

  pushLog("收获成功", `${owner.name} 收获 ${crop.name}，获得 ${crop.reward} G。`);

  plot.status = "empty";
  plot.cropId = null;
  plot.owner = null;
  plot.plantedAt = null;
  plot.readyAt = null;

  saveAndRender();
}

function pushLog(title, detail) {
  state.logs.unshift({
    id: Date.now() + Math.random(),
    title,
    detail,
    time: formatTimestamp(Date.now()),
  });
  state.logs = state.logs.slice(0, 30);
  saveState();
}

function currentPlayer() {
  return state.players[state.activePlayer];
}

function saveAndRender(shouldSave = true) {
  if (shouldSave) saveState();
  renderAll();
}

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function loadState() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (!saved) return structuredClone(defaultState);

    return {
      ...structuredClone(defaultState),
      ...saved,
      timer: { ...structuredClone(defaultState.timer), ...saved.timer },
      players: saved.players?.length === 2 ? saved.players : structuredClone(defaultState.players),
      farmPlots: saved.farmPlots?.length ? saved.farmPlots : structuredClone(defaultState.farmPlots),
      logs: saved.logs?.length ? saved.logs : structuredClone(defaultState.logs),
    };
  } catch {
    return structuredClone(defaultState);
  }
}

function syncTimerFromState() {
  if (!state.timer.isRunning || !state.timer.endsAt) {
    state.timer.remainingSeconds = state.timer.selectedMinutes * 60;
    return;
  }

  state.timer.remainingSeconds = Math.max(
    0,
    Math.round((state.timer.endsAt - Date.now()) / 1000)
  );
}

function formatClock(totalSeconds) {
  const minutes = String(Math.floor(totalSeconds / 60)).padStart(2, "0");
  const seconds = String(totalSeconds % 60).padStart(2, "0");
  return `${minutes}:${seconds}`;
}

function ensureDailyReset() {
  const currentDate = todayKey();
  if (state.lastActiveDate === currentDate) return;

  state.players.forEach((player) => {
    player.todayFocusMinutes = 0;
  });
  state.lastActiveDate = currentDate;
  pushLog("新的一天", "每日专注时间已刷新，继续让农场热闹起来吧。");
  saveState();
}

function formatTimestamp(timestamp) {
  return new Date(timestamp).toLocaleString("zh-CN", {
    hour: "2-digit",
    minute: "2-digit",
    month: "2-digit",
    day: "2-digit",
  });
}

function describePlot(plot, crop) {
  if (plot.status === "empty") return `第 ${plot.id} 块农田，空闲`;
  if (!crop) return `第 ${plot.id} 块农田，已种植`;
  return `第 ${plot.id} 块农田，${crop.name}，状态 ${plot.status}`;
}

function todayKey() {
  const date = new Date();
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}
