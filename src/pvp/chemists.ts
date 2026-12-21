export const CHEMISTS = {
  lavoisier: {
    name: '拉瓦锡', full: '安托万·拉瓦锡', years: '1743–1794', mark: '⚖', tint: '#e7c78f',
    title: '守恒的祝福', role: '防御',
    history: '以精确称量研究化学变化，系统阐明质量守恒。',
    story: '你拂去铜秤上的灰，把失落的砝码放回托盘。每当方程左右守恒，实验台便替你挡下一击。',
    skill: '每局前两次正确配平，本回合各获得 5 点护盾。',
    source: 'https://www.acs.org/education/whatischemistry/landmarks/lavoisier.html',
  },
  boyle: {
    name: '波义耳', full: '罗伯特·波义耳', years: '1627–1691', mark: '↟', tint: '#9bb9cd',
    title: '气体定律的祝福', role: '爆发',
    history: '研究恒温下气体压强与体积的关系。',
    story: '一台旧气泵在雾中重新启动。实验台把你第一次成功产生的气体转成一道冲击波。',
    skill: '每局第一次打出生成气体的反应，追加 10 点伤害。',
    source: 'https://www.sciencehistory.org/education/scientific-biographies/robert-boyle/',
  },
  mendeleev: {
    name: '门捷列夫', full: '德米特里·门捷列夫', years: '1834–1907', mark: '▦', tint: '#d8a882',
    title: '周期表的祝福', role: '换牌',
    history: '在周期表中为未知元素留空，并预测其性质。',
    story: '你找到一张留着空格的手绘周期表。沿着相邻的元素推断下去，实验台会给出补上缺项的试剂。',
    skill: '每局两次，每回合最多换一张试剂。打出本次换牌新解锁的反应，额外造成 5 点伤害。',
    source: 'https://periodic-table.rsc.org/history/about',
  },
  avogadro: {
    name: '阿伏伽德罗', full: '阿梅代奥·阿伏伽德罗', years: '1776–1856', mark: '∝', tint: '#bdb1e2',
    title: '分子计数的祝福', role: '精攻',
    history: '提出同温同压下，等体积气体含有相同数目的分子。',
    story: '两只等大的玻璃容器仍挂在旧架上。你循着手记重新数清分子，仪器才肯放大反应。',
    skill: '每局前两次正确配平含气体产物的反应，各追加 5 点伤害。',
    source: 'https://www.sciencehistory.org/education/scientific-biographies/amedeo-avogadro/',
  },
  faraday: {
    name: '法拉第', full: '迈克尔·法拉第', years: '1791–1867', mark: 'ϟ', tint: '#91d2cd',
    title: '电解定律的祝福', role: '破盾',
    history: '建立电解定律，定量联系通过的电量与电极产物。',
    story: '你接上实验站的电解仪，电极间亮起一道光。电子转移为仪器蓄积力量，通电反应更能找到对方护盾的缝隙。',
    skill: '每局前两次通电、氧化还原类或置换反应，各追加 5 点伤害；通电反应还可穿透至多 5 点护盾。',
    source: 'https://www.rigb.org/explore-science/explore/person/michael-faraday-1791-1867',
  },
  arrhenius: {
    name: '阿伦尼乌斯', full: '斯万特·阿伦尼乌斯', years: '1859–1927', mark: '±', tint: '#a8c398',
    title: '电离的祝福', role: '进攻',
    history: '提出电解质在水溶液中解离为离子的理论。',
    story: '水槽看似平静，探针却读到了电流。你照着电离手记重新布置试剂，让溶液中的反应释放额外能量。',
    skill: '每局前两次沉淀、中和、复分解或产气类反应，正确配平追加 6 点伤害，其他配平结果追加 4 点。',
    source: 'https://www.sciencehistory.org/education/scientific-biographies/svante-august-arrhenius/',
  },
  sorensen: {
    name: '瑟伦森', full: '索伦·瑟伦森', years: '1868–1939', mark: 'pH', tint: '#b3c983',
    title: '酸碱刻度的祝福', role: '回复',
    history: '建立 pH 标度，让溶液的酸碱程度可以定量表达。',
    story: '你把酸碱刻度装回调节台。通过调控酸碱试剂，设备腾出能量修复受损的防护装置。',
    skill: '每局前两次生命未满时，打出以酸或碱为反应物的反应，各回复至多 5 点生命，再结算同回合伤害。',
    source: 'https://www.sciencehistory.org/education/scientific-biographies/soren-sorensen/',
  },
  curie: {
    name: '玛丽·居里', full: '玛丽·居里', years: '1867–1934', mark: '✥', tint: '#d9b4c0',
    title: '透视的祝福', role: '救急',
    history: '第一次世界大战期间推动移动 X 光设备用于检查伤员。',
    story: '你推开一辆检修车，车里还留着一张透视底片。危急时，诊断仪会标出护具的薄弱处，让你及时架起防护。',
    skill: '每局一次，回合开始时生命不高于 45，正确配平可获得 10 点护盾。',
    source: 'https://history.aip.org/exhibits/curie/war1.htm',
  },
} as const;

export type ChemistId = keyof typeof CHEMISTS;
export const CHEMIST_IDS = Object.keys(CHEMISTS) as ChemistId[];
const LEGACY_SKILLS: Partial<Record<ChemistId, string>> = {
  lavoisier: '每局前两次正确配平，本回合各获得 6 点护盾。',
  mendeleev: '每局一次，选择一张可替换的手牌，从候选试剂中选一种换入，获得新的反应。',
  avogadro: '每局前两次正确配平含气体产物的反应，各追加 6 点伤害。',
  faraday: '每局前两次通电反应，各追加 5 点伤害，且最多穿透 5 点当回合护盾。',
  arrhenius: '每局前两次沉淀或中和反应，各追加 6 点伤害。',
  sorensen: '每局前两次在生命未满时打出中和反应，各回复 7 点生命，再结算同回合伤害。',
  curie: '每局一次，回合开始时生命不高于 35，正确配平可获得 12 点护盾。',
};

export function blessingSkill(id: ChemistId, rebalanced = true) {
  return rebalanced ? CHEMISTS[id].skill : LEGACY_SKILLS[id] ?? CHEMISTS[id].skill;
}

export function blessingLimit(id: ChemistId, rebalanced = true) {
  return id === 'boyle' || id === 'curie' || id === 'mendeleev' && !rebalanced ? 1 : 2;
}
export function isChemist(value: unknown): value is ChemistId {
  return typeof value === 'string' && Object.hasOwn(CHEMISTS, value);
}
