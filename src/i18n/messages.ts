export type Locale = "zh-TW" | "zh-CN" | "en" | "ja";

export const LOCALES: readonly Locale[] = ["zh-TW", "zh-CN", "en", "ja"];

export const LOCALE_LABELS: Record<Locale, string> = {
  "zh-TW": "繁中",
  "zh-CN": "简中",
  en: "EN",
  ja: "日本語",
};

export interface StageCopy {
  name: string;
  clue: string;
}

export interface Messages {
  htmlLang: string;
  title: string;
  subtitle: string;
  tagline: string;
  playBtn: string;
  endlessBtn: string;
  stagesBtn: string;
  closeBtn: string;
  backMenuBtn: string;
  endTurnBtn: string;
  restartBtn: string;
  muteBtn: string;
  unmuteBtn: string;
  turnLabel: string;
  apLabel: string;
  waveLabel: string;
  bestLabel: string;
  parLabel: string;
  victoryTitle: string;
  victoryAllTitle: string;
  defeatTitle: string;
  defeatHint: string;
  nextStageBtn: string;
  nextWaveBtn: string;
  retryBtn: string;
  parBadge: string;
  killsLabel: string;
  combosLabel: string;
  ctaDemo: string;
  ctaFull: string;
  ctaGithub: string;
  ctaEcoLabel: string;
  ctaEco: {
    mc: string;
    wallpaper: string;
    demo: string;
  };
  endlessName: string;
  endlessClue: string;
  elements: {
    flame: string;
    frost: string;
    wall: string;
    vine: string;
  };
  elementHints: {
    flame: string;
    frost: string;
    wall: string;
    vine: string;
  };
  popups: {
    freeze: string;
    chill: string;
    shatter: string;
    burst: string;
    slam: string;
    steam: string;
    melt: string;
    root: string;
    blocked: string;
    ko: string;
  };
  stages: {
    "stage-1": StageCopy;
    "stage-2": StageCopy;
    "stage-3": StageCopy;
    "stage-4": StageCopy;
    "stage-5": StageCopy;
    "stage-6": StageCopy;
    "stage-7": StageCopy;
    "stage-8": StageCopy;
  };
}

export const MESSAGES: Record<Locale, Messages> = {
  "zh-TW": {
    htmlLang: "zh-Hant",
    title: "碎界微縮版",
    subtitle: "Shattered Realms Mini",
    tagline: "元素連鎖地形戰術 · 3 秒看懂，一局 30 秒",
    playBtn: "開始挑戰",
    endlessBtn: "無盡波次",
    stagesBtn: "關卡",
    closeBtn: "關閉",
    backMenuBtn: "標題",
    endTurnBtn: "結束回合",
    restartBtn: "重開",
    muteBtn: "靜音",
    unmuteBtn: "音效",
    turnLabel: "回合",
    apLabel: "行動",
    waveLabel: "波次",
    bestLabel: "最佳",
    parLabel: "標準",
    victoryTitle: "清場成功！",
    victoryAllTitle: "全關卡突破！",
    defeatTitle: "戰線失守",
    defeatHint: "再試一次連鎖元素吧",
    nextStageBtn: "下一關",
    nextWaveBtn: "下一波",
    retryBtn: "再來一次",
    parBadge: "★ 標準達成",
    killsLabel: "擊破",
    combosLabel: "連鎖",
    ctaDemo: "完整 2.5D 試玩",
    ctaFull: "正式版",
    ctaGithub: "GitHub",
    ctaEcoLabel: "衍生生態",
    ctaEco: {
      mc: "Minecraft",
      wallpaper: "互動桌布",
      demo: "sr-demo",
    },
    endlessName: "無盡試煉",
    endlessClue: "靈活運用火冰牆藤求生",
    elements: {
      flame: "火",
      frost: "冰",
      wall: "牆",
      vine: "藤",
    },
    elementHints: {
      flame: "引草・爆藤・蒸水・融冰",
      frost: "結冰・凍結・碎擊推牆",
      wall: "擋箭・撞牆 +2 傷",
      vine: "定身・接火引爆",
    },
    popups: {
      freeze: "凍結!",
      chill: "寒霜",
      shatter: "碎擊!",
      burst: "藤爆!",
      slam: "撞壁!",
      steam: "蒸幕",
      melt: "融冰!",
      root: "定身",
      blocked: "格擋!",
      ko: "KO!",
    },
    stages: {
      "stage-1": { name: "引火燎原", clue: "點火草地，一擊連鎖" },
      "stage-2": { name: "凝冰碎擊", clue: "冰凍推撞石牆，再融冰" },
      "stage-3": { name: "藤火連環", clue: "先種藤，再點火引爆" },
      "stage-4": { name: "蒸幕掩護", clue: "火蒸河水擋箭，藤爆收割" },
      "stage-5": { name: "築牆反殺", clue: "起牆擋箭撞敵，火燒草" },
      "stage-6": { name: "冰火雙重奏", clue: "推落深淵，融冰燒草" },
      "stage-7": { name: "絕壁落淵", clue: "沿冰道碎擊推入虛空" },
      "stage-8": { name: "終章：元素交響", clue: "火牆冰藤，全元素連攜" },
    },
  },
  "zh-CN": {
    htmlLang: "zh-Hans",
    title: "碎界微缩版",
    subtitle: "Shattered Realms Mini",
    tagline: "元素连锁地形战术 · 3 秒看懂，一局 30 秒",
    playBtn: "开始挑战",
    endlessBtn: "无尽波次",
    stagesBtn: "关卡",
    closeBtn: "关闭",
    backMenuBtn: "标题",
    endTurnBtn: "结束回合",
    restartBtn: "重开",
    muteBtn: "静音",
    unmuteBtn: "音效",
    turnLabel: "回合",
    apLabel: "行动",
    waveLabel: "波次",
    bestLabel: "最佳",
    parLabel: "标准",
    victoryTitle: "清场成功！",
    victoryAllTitle: "全关卡突破！",
    defeatTitle: "战线失守",
    defeatHint: "再试一次元素连锁吧",
    nextStageBtn: "下一关",
    nextWaveBtn: "下一波",
    retryBtn: "再来一次",
    parBadge: "★ 标准达成",
    killsLabel: "击破",
    combosLabel: "连锁",
    ctaDemo: "完整 2.5D 试玩",
    ctaFull: "正式版",
    ctaGithub: "GitHub",
    ctaEcoLabel: "衍生生态",
    ctaEco: {
      mc: "Minecraft",
      wallpaper: "互动壁纸",
      demo: "sr-demo",
    },
    endlessName: "无尽试炼",
    endlessClue: "灵活运用火冰墙藤求生",
    elements: {
      flame: "火",
      frost: "冰",
      wall: "墙",
      vine: "藤",
    },
    elementHints: {
      flame: "引草・爆藤・蒸水・融冰",
      frost: "结冰・冻结・碎击推墙",
      wall: "挡箭・撞墙 +2 伤",
      vine: "定身・接火引爆",
    },
    popups: {
      freeze: "冻结!",
      chill: "寒霜",
      shatter: "碎击!",
      burst: "藤爆!",
      slam: "撞壁!",
      steam: "蒸幕",
      melt: "融冰!",
      root: "定身",
      blocked: "格挡!",
      ko: "KO!",
    },
    stages: {
      "stage-1": { name: "引火燎原", clue: "点火草地，一击连锁" },
      "stage-2": { name: "凝冰碎击", clue: "冰冻推撞石墙，再融冰" },
      "stage-3": { name: "藤火连环", clue: "先种藤，再点火引爆" },
      "stage-4": { name: "蒸幕掩护", clue: "火蒸河水挡箭，藤爆收割" },
      "stage-5": { name: "筑墙反杀", clue: "起墙挡箭撞敌，火烧草" },
      "stage-6": { name: "冰火二重奏", clue: "推落深渊，融冰烧草" },
      "stage-7": { name: "绝壁落渊", clue: "沿冰道碎击推入虚空" },
      "stage-8": { name: "终章：元素交响", clue: "火墙冰藤，全元素连携" },
    },
  },
  en: {
    htmlLang: "en",
    title: "Shattered Realms Mini",
    subtitle: "Elemental Terrain Tactics",
    tagline: "Read in 3s. Chain elements. Win in 30s.",
    playBtn: "Play",
    endlessBtn: "Endless",
    stagesBtn: "Stages",
    closeBtn: "Close",
    backMenuBtn: "Title",
    endTurnBtn: "End Turn",
    restartBtn: "Restart",
    muteBtn: "Mute",
    unmuteBtn: "SFX",
    turnLabel: "TURN",
    apLabel: "AP",
    waveLabel: "WAVE",
    bestLabel: "BEST",
    parLabel: "PAR",
    victoryTitle: "Stage Clear!",
    victoryAllTitle: "All Stages Clear!",
    defeatTitle: "Line Broken",
    defeatHint: "Chain another elemental combo.",
    nextStageBtn: "Next Stage",
    nextWaveBtn: "Next Wave",
    retryBtn: "Retry",
    parBadge: "★ Par Clear",
    killsLabel: "KO",
    combosLabel: "Combos",
    ctaDemo: "Full 2.5D Demo",
    ctaFull: "Main Game",
    ctaGithub: "GitHub",
    ctaEcoLabel: "Ecosystem",
    ctaEco: {
      mc: "Minecraft",
      wallpaper: "Wallpaper",
      demo: "sr-demo",
    },
    endlessName: "Endless Trial",
    endlessClue: "Chain Flame, Frost, Wall & Vine",
    elements: {
      flame: "Fire",
      frost: "Ice",
      wall: "Wall",
      vine: "Vine",
    },
    elementHints: {
      flame: "Burn grass · Burst vine · Steam",
      frost: "Freeze · Shatter knockback",
      wall: "Block LOS · +2 slam dmg",
      vine: "Root foes · Prime for Fire",
    },
    popups: {
      freeze: "FREEZE!",
      chill: "CHILL",
      shatter: "SHATTER!",
      burst: "BURST!",
      slam: "SLAM!",
      steam: "STEAM",
      melt: "MELT!",
      root: "ROOTED",
      blocked: "BLOCKED!",
      ko: "KO!",
    },
    stages: {
      "stage-1": { name: "Wildfire", clue: "Ignite grass for a chain KO" },
      "stage-2": { name: "Freeze & Shatter", clue: "Slam brute, then melt the ice" },
      "stage-3": { name: "Vine Burst", clue: "Sprout vines, detonate with fire" },
      "stage-4": { name: "Steam Cover", clue: "Vaporize river to block archer" },
      "stage-5": { name: "Wall Trap", clue: "Block shot, slam & burn grass" },
      "stage-6": { name: "Frost & Fire", clue: "Abyss push, melt & wildfire" },
      "stage-7": { name: "Abyss Push", clue: "Slide brutes into the void" },
      "stage-8": { name: "Elemental Finale", clue: "Combine all four elements" },
    },
  },
  ja: {
    htmlLang: "ja",
    title: "砕界ミニ",
    subtitle: "Shattered Realms Mini",
    tagline: "元素連鎖タクティクス・3秒で読めて30秒で決着",
    playBtn: "プレイ",
    endlessBtn: "エンドレス",
    stagesBtn: "ステージ",
    closeBtn: "閉じる",
    backMenuBtn: "タイトル",
    endTurnBtn: "ターン終了",
    restartBtn: "リトライ",
    muteBtn: "ミュート",
    unmuteBtn: "効果音",
    turnLabel: "TURN",
    apLabel: "AP",
    waveLabel: "WAVE",
    bestLabel: "記録",
    parLabel: "基準",
    victoryTitle: "クリア！",
    victoryAllTitle: "全ステージ制覇！",
    defeatTitle: "敗北",
    defeatHint: "もう一度元素を連鎖させよう",
    nextStageBtn: "次のステージ",
    nextWaveBtn: "次の波",
    retryBtn: "再挑戦",
    parBadge: "★ 基準達成",
    killsLabel: "撃破",
    combosLabel: "連鎖",
    ctaDemo: "2.5D 完全体験版",
    ctaFull: "正式版",
    ctaGithub: "GitHub",
    ctaEcoLabel: "関連作品",
    ctaEco: {
      mc: "Minecraft",
      wallpaper: "壁紙",
      demo: "sr-demo",
    },
    endlessName: "エンドレス試練",
    endlessClue: "火・氷・壁・藤で生き残れ",
    elements: {
      flame: "火",
      frost: "氷",
      wall: "壁",
      vine: "藤",
    },
    elementHints: {
      flame: "草焼・藤爆・蒸発・融解",
      frost: "結氷・凍結・粉砕ノック",
      wall: "射線遮断・衝突 +2",
      vine: "拘束・火で起爆",
    },
    popups: {
      freeze: "凍結!",
      chill: "冷却",
      shatter: "粉砕!",
      burst: "藤爆!",
      slam: "激突!",
      steam: "蒸気幕",
      melt: "融解!",
      root: "拘束",
      blocked: "遮断!",
      ko: "KO!",
    },
    stages: {
      "stage-1": { name: "火炎連鎖", clue: "草に点火して一掃しよう" },
      "stage-2": { name: "氷結粉砕", clue: "凍結して壁に激突、氷を溶かす" },
      "stage-3": { name: "藤火起爆", clue: "藤を生やして火で爆破" },
      "stage-4": { name: "蒸気隠蔽", clue: "川を蒸発させて弓を遮断" },
      "stage-5": { name: "築壁反撃", clue: "壁で矢を止め、草を燃やす" },
      "stage-6": { name: "氷火二重奏", clue: "奈落へ押し、融解と延焼" },
      "stage-7": { name: "絶壁落とし", clue: "氷上を滑らせて奈落へ" },
      "stage-8": { name: "終章：元素交響", clue: "四元素すべてで連携突破" },
    },
  },
};

export function normalizeLocale(input: string | null | undefined): Locale | undefined {
  if (!input) return undefined;
  const lower = input.toLowerCase();
  if (lower.startsWith("zh-cn") || lower.startsWith("zh-sg") || lower.startsWith("zh-hans")) return "zh-CN";
  if (lower.startsWith("zh")) return "zh-TW";
  if (lower.startsWith("ja")) return "ja";
  if (lower.startsWith("en")) return "en";
  return undefined;
}

export function detectInitialLocale(search = "", navLang = ""): Locale {
  if (search) {
    const params = new URLSearchParams(search);
    const fromQuery = normalizeLocale(params.get("lang"));
    if (fromQuery) return fromQuery;
  }
  return normalizeLocale(navLang) ?? "zh-TW";
}
