/**
 * Original, bilingual numerical drills for the smaller shared-bank units.
 * Unit codes follow the shared question format. Each template has a fixed,
 * addressable set of variants so old notebook entries can always be replayed.
 * All units required by the answer are written in the prompt.
 */
import type { AcademyItem } from './academy.js';

type Problem = [zh: string, en: string, answer: number, why: string, distractors?: number[]];
type Drill = [
  unit: string,
  key: string,
  topic: string,
  level: 1 | 2 | 3,
  build: (n: number, k: number) => Problem,
];
const fmt = (n: number) => String(Number(n.toFixed(5)));
const drills: Drill[] = [
  [
    'math-P3',
    'der',
    '链式法则',
    2,
    (n) => [
      'y = (' + n + 'x + 1)³。求 x = 0 时的 dy/dx。',
      'For y = (' + n + 'x + 1)³ find dy/dx at x = 0.',
      3 * n,
      '链式法则给出 3 × ' + n + ' × (' + n + 'x + 1)²，代入 x = 0。',
      [n, 3, n * n, 3 * n * n],
    ],
  ],
  [
    'math-P3',
    'logs',
    '对数',
    1,
    (n) => [
      'ln x = ln ' + n + ' + ln 3。求 x。',
      'Given ln x = ln ' + n + ' + ln 3, find x.',
      3 * n,
      '对数相加相当于真数相乘，所以 x = ' + n + ' × 3。',
      [n + 3, n - 3, 3 * n + 1, n * n],
    ],
  ],
  [
    'math-P3',
    'inverse',
    '反函数',
    2,
    (n, k) => [
      'f(x) = ' + k + 'x − ' + n + '。求 f⁻¹(' + (k * (n + 1) - n) + ')。',
      'If f(x) = ' + k + 'x − ' + n + ', evaluate f⁻¹(' + (k * (n + 1) - n) + ').',
      n + 1,
      '把输出值加上 ' + n + '，再除以 ' + k + '，得到输入值。',
      [n, n + 2, k * n, 2 * n],
    ],
  ],
  [
    'math-P4',
    'int',
    '分部积分',
    3,
    (n) => [
      '设 I 是 ' + 4 * n + 'x ln x 在 x = 1 到 x = e 上的定积分。若 I = a(e² + 1)，求 a。',
      'The integral of ' + 4 * n + 'x ln x from x = 1 to e is a(e² + 1). Find a.',
      n,
      '分部积分得 ' + 2 * n + 'x² ln x − ' + n + 'x²。代入两端得 ' + n + '(e² + 1)。',
      [2 * n, 4 * n, -n, -2 * n],
    ],
  ],
  [
    'math-P4',
    'vect',
    '空间向量',
    2,
    (n, k) => [
      'a = (' + n + ', 2, −1)，b = (3, ' + k + ', 4)。求 a · b。',
      'Given a = (' + n + ', 2, −1) and b = (3, ' + k + ', 4), find a · b.',
      3 * n + 2 * k - 4,
      '对应分量相乘再相加，得到 3 × ' + n + ' + 2 × ' + k + ' − 4。',
      [3 * n + 2 * k + 4, 3 * n + 2 * k, 3 * n - 2 * k - 4],
    ],
  ],
  [
    'math-P4',
    'partial',
    '部分分式',
    2,
    (n, k) => [
      '若 ' + n * k + '/[x(x + ' + k + ')] = A/x + B/(x + ' + k + ') 恒成立，求 A。',
      'If ' + n * k + '/[x(x + ' + k + ')] = A/x + B/(x + ' + k + ') is an identity, find A.',
      n,
      '通分后令 x = 0，得 ' + k + 'A = ' + n * k + '。',
      [-n, n * k, -n * k],
    ],
  ],
  [
    'math-M1',
    'motion',
    '直线运动',
    1,
    (n, k) => [
      '质点初速度 ' + n + ' m/s，沿运动方向以 2 m/s² 匀加速 ' + k + ' s。末速度是多少 m/s？',
      'A particle starts at ' +
        n +
        ' m/s and accelerates in the same direction at 2 m/s² for ' +
        k +
        ' s. Find its final speed in m/s.',
      n + 2 * k,
      '使用 v = u + at，得到 ' + n + ' + 2 × ' + k + '。',
      [n + k, n + 2 * k * k, 2 * k],
    ],
  ],
  [
    'math-M1',
    'force',
    '合力',
    2,
    (n, k) => [
      '质量 ' +
        k +
        ' kg 的物体沿水平直线运动。向前拉力 ' +
        (k * n + 4) +
        ' N，阻力 4 N。加速度是多少 m/s²？',
      'A ' +
        k +
        ' kg body is pulled horizontally by ' +
        (k * n + 4) +
        ' N against a 4 N resistance. Find its acceleration in m/s².',
      n,
      '先扣除阻力，再用 a = F净/m，得 ' + k * n + ' ÷ ' + k + '。',
      [n * k, n + 4, n * k + 4],
    ],
  ],
  [
    'math-M1',
    'turn',
    '力矩平衡',
    2,
    (n, k) => [
      '水平轻杆在支点左侧 ' +
        k +
        ' m 处受 ' +
        n * 2 +
        ' N 的竖直向下力。右侧 2 m 处需多大的向下力（N）才能平衡？',
      'A light horizontal rod pivots at O. A downward force of ' +
        n * 2 +
        ' N acts ' +
        k +
        ' m left of O. What downward force in N balances it 2 m to the right?',
      n * k,
      '顺时针与逆时针力矩相等，2F = ' + n * 2 + ' × ' + k + '。',
      [n * 2, n * k * 2, n + k, 4 * n * k],
    ],
  ],
  [
    'math-M2',
    'energy',
    '功与能',
    1,
    (n, k) => [
      '质量为 ' + 2 * k + ' kg 的质点以 ' + n + ' m/s 运动。动能是多少 J？',
      'A particle of mass ' + 2 * k + ' kg moves at ' + n + ' m/s. Find its kinetic energy in J.',
      k * n * n,
      '动能为 ½mv²，即 ' + k + ' × ' + n + '²。',
      [2 * k * n * n, k * n, 2 * k * n],
    ],
  ],
  [
    'math-M2',
    'impact',
    '碰撞恢复系数',
    2,
    (n) => [
      '光滑小球以 ' + 4 * n + ' m/s 垂直撞上固定墙。恢复系数为 0.75，反弹速率是多少 m/s？',
      'A smooth ball hits a fixed wall normally at ' +
        4 * n +
        ' m/s. The coefficient of restitution is 0.75. Find its rebound speed in m/s.',
      3 * n,
      '反弹速率等于接近速率乘恢复系数，0.75 × ' + 4 * n + '。',
      [n, 2 * n, 4 * n],
    ],
  ],
  [
    'math-M2',
    'vel',
    '变加速运动',
    3,
    (n, k) => [
      '速度 v = ' + n + 't² + 2t（m/s）。求 t = ' + k + ' s 时的加速度（m/s²）。',
      'Velocity is v = ' + n + 't² + 2t in m/s. Find the acceleration in m/s² at t = ' + k + ' s.',
      2 * n * k + 2,
      '加速度为 dv/dt = ' + 2 * n + 't + 2，再代入给定时间。',
      [n * k + 2, 2 * n * k, n * k * k + 2 * k],
    ],
  ],
  [
    'math-S1',
    'mean',
    '编码与均值',
    1,
    (n, k) => [
      'X 的均值是 ' + n + '。若 Y = ' + k + 'X + 6，Y 的均值是多少？',
      'The mean of X is ' + n + '. If Y = ' + k + 'X + 6, find the mean of Y.',
      k * n + 6,
      '均值按同样的线性规则变化，得到 ' + k + ' × ' + n + ' + 6。',
      [k * n, n + 6, k * (n + 6)],
    ],
  ],
  [
    'math-S1',
    'var',
    '方差变换',
    2,
    (n, k) => [
      'Var(X) = ' + n + '。若 Y = ' + k + 'X − 4，求 Var(Y)。',
      'Given Var(X) = ' + n + ' and Y = ' + k + 'X − 4, find Var(Y).',
      n * k * k,
      '平移不改变方差。倍乘 ' + k + ' 后，方差乘以 ' + k + '²。',
      [n * k, n * k * k - 4, n * k - 4],
    ],
  ],
  [
    'math-S1',
    'prob',
    '条件概率',
    2,
    (n) => [
      '40 人参加物理社，其中 ' +
        n +
        ' 人也参加数学社。从物理社随机选一人，同时参加数学社的概率是多少（%）？',
      'Of 40 physics club members, ' +
        n +
        ' are also in maths club. What percentage of physics members belong to maths club?',
      2.5 * n,
      '条件限定为物理社，分母是 40。用 ' + n + ' ÷ 40 × 100。',
      [n, 2 * n, 5 * n, 100 - 2.5 * n],
    ],
  ],
  [
    'math-S2',
    'bin',
    '二项分布',
    1,
    (n) => [
      'X ~ B(' + 5 * n + ', 0.4)。求 E(X)。',
      'X ~ B(' + 5 * n + ', 0.4). Find E(X).',
      2 * n,
      '二项分布的期望为试验次数乘成功概率，得到 ' + 5 * n + ' × 0.4。',
      [3 * n, 5 * n, 1.2 * n],
    ],
  ],
  [
    'math-S2',
    'poisson',
    '泊松分布',
    2,
    (n, k) => [
      '来电服从泊松过程，平均每小时 ' + 6 * n + ' 次。求 ' + 10 * k + ' 分钟内来电次数的方差。',
      'Calls form a Poisson process with mean ' +
        6 * n +
        ' per hour. Find the variance of the number of calls in ' +
        10 * k +
        ' minutes.',
      n * k,
      '先按时间比例缩放均值，泊松分布的方差等于对应时段的均值。',
      [n, 6 * n, n * k * k, n + k],
    ],
  ],
  [
    'math-S2',
    'uniform',
    '连续均匀分布',
    2,
    (n) => [
      'X 在区间 [10, 50] 上均匀分布。求 P(X < ' + (n + 10) + ')，以百分数表示。',
      'X is uniform on [10, 50]. Find P(X < ' + (n + 10) + ') as a percentage.',
      2.5 * n,
      '所求区间长度为 ' + n + '，总长度为 40。概率为两者的比。',
      [100 - 2.5 * n, 2 * n, n + 10, 2.5 * (n + 10)],
    ],
  ],
  [
    'math-D1',
    'tree',
    '最小生成树',
    1,
    (n) => [
      '一个有 ' + (n + 12) + ' 个顶点的连通网络，其最小生成树有几条边？',
      'A connected network has ' +
        (n + 12) +
        ' vertices. How many edges are in its minimum spanning tree?',
      n + 11,
      '任意含 V 个顶点的树均有 V − 1 条边。',
      [n + 12, n + 13, n + 10],
    ],
  ],
  [
    'math-D1',
    'route',
    '路线检查',
    3,
    (n, k) => [
      '无向连通网络的边权均为正，总权重为 ' +
        (80 + 3 * n) +
        '。仅有两个奇点，最短距离为 ' +
        (n + k) +
        '。遍历所有边并回到起点的最短路线长度是多少？',
      'A connected undirected network has positive weights totalling ' +
        (80 + 3 * n) +
        '. Its only two odd vertices are ' +
        (n + k) +
        ' apart by the shortest path. Find the minimum length of a closed route covering all edges.',
      80 + 4 * n + k,
      '重复连接两奇点的最短路径，使全部顶点为偶点。总权重加 ' + (n + k) + '。',
      [80 + 3 * n, 80 + 5 * n + 2 * k, 80 + 2 * n - k],
    ],
  ],
  [
    'math-D1',
    'float',
    '关键路径',
    2,
    (n, k) => [
      '某活动最早开始时间为 ' + k + '，最迟结束时间为 ' + (n + k + 7) + '，工期为 7。求总浮时。',
      'An activity has earliest start ' +
        k +
        ', latest finish ' +
        (n + k + 7) +
        ' and duration 7. Find its total float.',
      n,
      '总浮时为最迟结束时间减最早开始时间再减工期。',
      [n + 7, n + k, n + k + 7],
    ],
  ],

  [
    'physics-U3',
    'spread',
    '重复读数',
    1,
    (n) => [
      '长度的三次读数为 ' +
        (100 - n) +
        '、100、' +
        (100 + n) +
        ' mm。以半极差估算绝对不确定度，结果是多少 mm？',
      'Three readings are ' +
        (100 - n) +
        ', 100 and ' +
        (100 + n) +
        ' mm. Estimate the absolute uncertainty in mm using half the range.',
      n,
      '最大值减最小值得 ' + 2 * n + ' mm，再除以 2。',
      [2 * n, n / 2, 3 * n],
    ],
  ],
  [
    'physics-U3',
    'gradient',
    '图像斜率',
    2,
    (n, k) => [
      'F 对 x 的直线图经过 (2 mm, 5 N) 和 (' +
        (2 + k) +
        ' mm, ' +
        (5 + k * n) +
        ' N)。斜率是多少 N/mm？',
      'A straight line on an F against x graph passes through (2 mm, 5 N) and (' +
        (2 + k) +
        ' mm, ' +
        (5 + k * n) +
        ' N). Find its gradient in N/mm.',
      n,
      '用 ΔF/Δx。两点的纵坐标差为 ' + k * n + ' N，横坐标差为 ' + k + ' mm。',
      [n * k, n + 5, 1000 * n],
    ],
  ],
  [
    'physics-U3',
    'scale',
    '相对不确定度',
    2,
    (n) => [
      '某读数为 50.0 cm，绝对不确定度为 ' + fmt(n / 10) + ' cm。百分不确定度是多少（%）？',
      'A length is 50.0 cm with absolute uncertainty ' +
        fmt(n / 10) +
        ' cm. Find the percentage uncertainty.',
      n / 5,
      '用绝对不确定度除以读数，再乘 100。',
      [n / 10, n * 2, n / 50],
    ],
  ],
  [
    'physics-U6',
    'exp',
    '线性化',
    3,
    (n) => [
      'V = V₀e^(−t/τ)。ln(V/V₀) 对 t 的图像斜率为 −1/' + n + ' s⁻¹，求 τ，单位为秒。',
      'V = V₀e^(−t/τ). The gradient of ln(V/V₀) against t is −1/' + n + ' s⁻¹. Find τ in seconds.',
      n,
      '取对数后斜率为 −1/τ，因此时间常量取斜率的负倒数。',
      [n * 2, -n, n / 2],
    ],
  ],
  [
    'physics-U6',
    'count',
    '本底修正',
    1,
    (n, k) => [
      '计数器在 ' +
        k +
        ' min 内共记录 ' +
        k * (10 * n + 15) +
        ' 次。本底为每分钟 15 次。修正后每分钟多少次？',
      'A counter records ' +
        k * (10 * n + 15) +
        ' counts in ' +
        k +
        ' min, including a background of 15 per minute. Find the corrected count rate per minute.',
      10 * n,
      '先除以测量时间，得到每分钟 ' + (10 * n + 15) + ' 次，再减去本底计数率。',
      [10 * n + 15, 10 * n + 30, 10 * n * k],
    ],
  ],
  [
    'physics-U6',
    'power',
    '误差传播',
    2,
    (n, k) => [
      '已知 Q = a²/b。a 和 b 的百分不确定度分别为 ' +
        fmt(n / 10) +
        '% 和 ' +
        fmt(k / 10) +
        '%。求 Q 的近似最大百分不确定度（%）。',
      'For Q = a²/b, the percentage uncertainties in a and b are ' +
        fmt(n / 10) +
        '% and ' +
        fmt(k / 10) +
        '%. Estimate the maximum percentage uncertainty in Q.',
      (2 * n + k) / 10,
      '乘除时相对不确定度相加，平方项取两倍。结果为 2 × ' +
        fmt(n / 10) +
        ' + ' +
        fmt(k / 10) +
        '。',
      [(n + k) / 10, Math.abs(2 * n - k) / 10, (n + 2 * k) / 10],
    ],
  ],
  [
    'chem-U3',
    'titre',
    '滴定读数',
    1,
    (n, k) => [
      '滴定前后滴定管读数为 ' +
        (k + 0.1).toFixed(2) +
        ' 和 ' +
        (k + n + 0.35).toFixed(2) +
        ' cm³。用去溶液多少 cm³？',
      'Burette readings before and after delivery are ' +
        (k + 0.1).toFixed(2) +
        ' and ' +
        (k + n + 0.35).toFixed(2) +
        ' cm³. Find the volume delivered in cm³.',
      n + 0.25,
      '滴定管读数沿刻度向下增大，体积为末读数减初读数。',
      [n + 0.45, n + k + 0.35, n - 0.25],
    ],
  ],
  [
    'chem-U3',
    'mole',
    '物质的量',
    2,
    (n) => [
      '浓度为 0.20 mol dm⁻³ 的溶液有 ' + 5 * n + ' cm³。溶质的物质的量是多少 mmol？',
      'A solution has concentration 0.20 mol dm⁻³ and volume ' +
        5 * n +
        ' cm³. How much solute is present in mmol?',
      n,
      '1 mol dm⁻³ 等于 1 mmol cm⁻³，所以 n = 0.20 × ' + 5 * n + ' mmol。',
      [5 * n, n * 10, n / 1000],
    ],
  ],
  [
    'chem-U3',
    'yield',
    '百分产率',
    2,
    (n) => [
      '某纯产物的理论产量为 5.00 g，实际得到 ' + (n / 5).toFixed(2) + ' g。百分产率为多少（%）？',
      'A pure product has theoretical mass 5.00 g and actual mass ' +
        (n / 5).toFixed(2) +
        ' g. Calculate the percentage yield.',
      4 * n,
      '产率 = 实际产量 ÷ 理论产量 × 100%。',
      [2 * n, 100 - 4 * n, n / 25],
    ],
  ],
  [
    'chem-U4',
    'order',
    '速率方程',
    2,
    (n, k) => [
      '速率 r = k[A]²。只把 [A] 增至原来的 ' +
        k +
        ' 倍，原速率为 ' +
        n +
        ' 个单位。新速率是多少个单位？',
      'The rate is r = k[A]². Only [A] changes, increasing by a factor of ' +
        k +
        '. The initial rate is ' +
        n +
        ' units. Find the new rate in these units.',
      n * k * k,
      '二级反应的速率随浓度的平方变化，原速率乘 ' + k + '²。',
      [n * k, n + k * k, n * k * k * k],
    ],
  ],
  [
    'chem-U4',
    'free',
    '吉布斯自由能',
    3,
    (n) => [
      'ΔH = ' + (20 + n) + ' kJ mol⁻¹，ΔS = 100 J K⁻¹ mol⁻¹。在 300 K 下，ΔG 是多少 kJ mol⁻¹？',
      'ΔH = ' + (20 + n) + ' kJ mol⁻¹ and ΔS = 100 J K⁻¹ mol⁻¹. Find ΔG at 300 K in kJ mol⁻¹.',
      n - 10,
      '先将熵变换为 0.100 kJ K⁻¹ mol⁻¹。ΔG = ΔH − TΔS = ' + (20 + n) + ' − 30。',
      [n + 50, 10 - n, 20 + n, n - 20],
    ],
  ],
  [
    'chem-U4',
    'kc',
    '化学平衡',
    2,
    (n) => [
      '对 A ⇌ B，平衡时 [A] = 0.10、[B] = ' + (n / 10).toFixed(2) + '，单位均为 mol dm⁻³。求 Kc。',
      'For A ⇌ B at equilibrium, [A] = 0.10 and [B] = ' +
        (n / 10).toFixed(2) +
        ' in mol dm⁻³. Find Kc.',
      n,
      '系数均为 1，所以 Kc = [B]/[A]。',
      [n / 10, n * 10, n / 100],
    ],
  ],
  [
    'chem-U5',
    'potential',
    '标准电池电势',
    2,
    (n) => [
      '两对半电池的标准还原电势分别为 +' +
        (n / 20).toFixed(2) +
        ' V 和 −0.25 V。求自发电池的标准电势（V）。',
      'Two standard reduction potentials are +' +
        (n / 20).toFixed(2) +
        ' V and −0.25 V. Find the standard emf of the spontaneous cell in V.',
      (n + 5) / 20,
      '较高者作阴极。用阴极还原电势减阳极还原电势，注意减负数。',
      [(n - 5) / 20, -(n + 5) / 20, n / 20],
    ],
  ],
  [
    'chem-U5',
    'redox',
    '氧化还原计量',
    2,
    (n) => [
      '酸性条件下，1 mol MnO₄⁻ 变为 Mn²⁺ 可氧化 5 mol Fe²⁺。' +
        n +
        ' mmol MnO₄⁻ 可氧化多少 mmol Fe²⁺？',
      'In acid, 1 mol of MnO₄⁻ reduced to Mn²⁺ oxidises 5 mol of Fe²⁺. How many mmol of Fe²⁺ react with ' +
        n +
        ' mmol of MnO₄⁻?',
      5 * n,
      '氧化剂与 Fe²⁺ 的物质的量之比为 1∶5。',
      [n / 5, n, 2 * n],
    ],
  ],
  [
    'chem-U5',
    'ligands',
    '配位键',
    1,
    (n) => [
      '含 ' +
        n +
        ' mmol [M(en)₃]²⁺ 的溶液中，有多少 mmol 的 en 配体处于配位状态？假设配离子完全保持结构。',
      'A solution contains ' +
        n +
        ' mmol of intact [M(en)₃]²⁺ ions. How many mmol of en ligands are coordinated?',
      3 * n,
      '每个配离子有 3 个 en 配体。配位数 6 指配位原子数。',
      [6 * n, 2 * n, n],
    ],
  ],
  [
    'chem-U6',
    'slope',
    '反应速率图',
    2,
    (n, k) => [
      '某反应生成气体的体积曲线上，一条切线在相隔 ' +
        k +
        ' s 的两点间上升 ' +
        n * k +
        ' cm³。切线表示的速率是多少 cm³ s⁻¹？',
      'On a gas volume–time graph, a tangent rises by ' +
        n * k +
        ' cm³ over ' +
        k +
        ' s. What rate in cm³ s⁻¹ does the tangent represent?',
      n,
      '瞬时速率为切线斜率，计算 ΔV/Δt。',
      [n * k, n * k * k, n + k],
    ],
  ],
  [
    'chem-U6',
    'dilute',
    '标准曲线与稀释',
    2,
    (n, k) => [
      '把 10 cm³ 原液稀释至 ' +
        10 * k +
        ' cm³。由标准曲线读出稀释后的浓度为 ' +
        n +
        ' mmol dm⁻³。原液浓度是多少 mmol dm⁻³？',
      'A 10 cm³ sample is diluted to ' +
        10 * k +
        ' cm³. A calibration graph gives ' +
        n +
        ' mmol dm⁻³ for the diluted solution. Find the original concentration in mmol dm⁻³.',
      n * k,
      '稀释前后溶质总量不变。原液浓度应乘回稀释倍数 ' + k + '。',
      [n, n * k * 10, n + k],
    ],
  ],
  [
    'chem-U6',
    'spectrum',
    '光谱数据',
    3,
    (n) => [
      '吸光度与浓度成正比。标准溶液的浓度为 4 mmol dm⁻³，吸光度为 0.20。在相同条件下吸光度为 ' +
        (n * 0.05).toFixed(2) +
        ' 的样品浓度是多少 mmol dm⁻³？',
      'Absorbance is proportional to concentration. A 4 mmol dm⁻³ standard gives 0.20. Under the same conditions, find the concentration in mmol dm⁻³ for absorbance ' +
        (n * 0.05).toFixed(2) +
        '.',
      n,
      '先用标准溶液求出每单位吸光度对应的浓度 4/0.20 = 20，再乘样品吸光度。',
      [n / 4, n * 4, n / 2],
    ],
  ],

  [
    'bio-U1',
    'cardiac',
    '心输出量',
    1,
    (n) => [
      '每搏输出量为 ' + (50 + n) + ' cm³，心率为每分钟 80 次。心输出量是多少 cm³ min⁻¹？',
      'Stroke volume is ' +
        (50 + n) +
        ' cm³ and heart rate is 80 beats per minute. Find cardiac output in cm³ min⁻¹.',
      80 * (50 + n),
      '一分钟的输出量等于每搏输出量乘每分钟心跳次数。',
      [60 * (50 + n), (80 * (50 + n)) / 1000, 100 * (50 + n)],
    ],
  ],
  [
    'bio-U1',
    'bases',
    '碱基配对',
    2,
    (n) => [
      '一段双链 DNA 中，腺嘌呤占 ' + (10 + n) + '%。鸟嘌呤占全部碱基的百分之几？',
      'In a double-stranded DNA molecule, adenine accounts for ' +
        (10 + n) +
        '% of bases. What percentage is guanine?',
      40 - n,
      'A 与 T 等量，剩余部分由 G 和 C 平分。G 的百分比是 50 − ' + (10 + n) + '。',
      [10 + n, 80 - 2 * n, 90 - n, 50 - n],
    ],
  ],
  [
    'bio-U1',
    'fat',
    '相对变化',
    2,
    (n) => [
      '两份等质量食品中脂肪含量由 40 g 降至 ' +
        (40 - n) +
        ' g。与原来相比，脂肪含量降低了百分之几？',
      'Fat in equal portions of a food falls from 40 g to ' +
        (40 - n) +
        ' g. Find the percentage reduction from the original value.',
      2.5 * n,
      '减少量为 ' + n + ' g。相对变化以初始值 40 g 为分母。',
      [n, 100 - 2.5 * n, 2 * n],
    ],
  ],
  [
    'bio-U2',
    'mitosis',
    '细胞周期',
    1,
    (n) => [
      '一张图像中有 200 个细胞，其中 ' + 2 * n + ' 个正在有丝分裂。以百分数表示有丝分裂指数。',
      'An image shows 200 cells, of which ' +
        2 * n +
        ' are undergoing mitosis. Give the mitotic index as a percentage.',
      n,
      '有丝分裂指数 = 正在分裂的细胞数 ÷ 细胞总数，转换为百分数。',
      [2 * n, n / 2, n / 100],
    ],
  ],
  [
    'bio-U2',
    'scale',
    '细胞大小',
    2,
    (n, k) => [
      '某细胞在图上的长度为 ' + k * n + ' mm，放大倍数为 ×' + k * 1000 + '。实际长度是多少 μm？',
      'A cell image is ' +
        k * n +
        ' mm long at ×' +
        k * 1000 +
        ' magnification. Find its actual length in μm.',
      n,
      '先将图像长度乘 1000 换成 μm，再除以放大倍数。',
      [k * n, n * 1000, n / 1000],
    ],
  ],
  [
    'bio-U2',
    'area',
    '表面积体积比',
    3,
    (n) => [
      '把细胞近似看成立方体，边长为 ' + 6 * n + ' μm。其体积与表面积之比 V/A 为多少 μm？',
      'A cell is modelled as a cube of side ' +
        6 * n +
        ' μm. Find its volume-to-surface-area ratio V/A in μm.',
      n,
      '立方体体积为边长的三次方，表面积为边长平方的 6 倍。V/A 等于边长除以 6。',
      [6 * n, n * n, n * n * n],
    ],
  ],
  [
    'bio-U3',
    'scale',
    '比例尺',
    1,
    (n) => [
      '照片上的 10 mm 比例尺代表实际长度 50 μm。照片中长 ' + n + ' mm 的结构实际有多长（μm）？',
      'A 10 mm scale bar on a photograph represents 50 μm. What is the actual length in μm of a structure measuring ' +
        n +
        ' mm on the photograph?',
      5 * n,
      '每毫米图像代表 5 μm 的实际长度，按比例换算。',
      [n / 5, n * 10, n * 50],
    ],
  ],
  [
    'bio-U3',
    'range',
    '数据离散程度',
    1,
    (n, k) => [
      '一组植物组织的长度为 ' +
        k +
        '、' +
        (k + 1) +
        '、' +
        (k + n) +
        '、' +
        (k + 2) +
        ' mm。极差是多少 mm？',
      'Plant tissue lengths are ' +
        k +
        ', ' +
        (k + 1) +
        ', ' +
        (k + n) +
        ' and ' +
        (k + 2) +
        ' mm. What is the range in mm?',
      n,
      '极差为最大观测值减最小观测值。',
      [n + k, n / 2, n + 1],
    ],
  ],
  [
    'bio-U3',
    'mass',
    '质量变化百分比',
    2,
    (n) => [
      '某植物组织样本的质量由 2.00 g 增至 ' + (2 + n / 50).toFixed(2) + ' g。求质量增加百分比。',
      'A plant tissue sample increases in mass from 2.00 g to ' +
        (2 + n / 50).toFixed(2) +
        ' g. Find the percentage increase.',
      n,
      '先求质量增加量，再除以初始质量 2.00 g 并乘 100。',
      [2 * n, n / 2, 100 + n],
    ],
  ],
  [
    'bio-U4',
    'npp',
    '生态系统生产力',
    1,
    (n, k) => [
      '某生态系统的总初级生产力为 ' +
        (100 * n + 10 * k) +
        '，生产者呼吸消耗为 ' +
        10 * k +
        '，单位均为 kJ m⁻² yr⁻¹。求同单位的净初级生产力。',
      'Gross primary productivity is ' +
        (100 * n + 10 * k) +
        ' and producer respiration is ' +
        10 * k +
        ' in kJ m⁻² yr⁻¹. Find net primary productivity in the same units.',
      100 * n,
      '净初级生产力 NPP = 总初级生产力 GPP − 生产者呼吸消耗。',
      [100 * n + 20 * k, 100 * n + 10 * k, 100 * n - 10 * k],
    ],
  ],
  [
    'bio-U4',
    'energy',
    '营养级传递效率',
    2,
    (n) => [
      '两个相邻营养级的生产量依次为 5000 和 ' + 50 * n + ' kJ m⁻² yr⁻¹。能量传递效率为百分之几？',
      'Production at successive trophic levels is 5000 and ' +
        50 * n +
        ' kJ m⁻² yr⁻¹. Find the transfer efficiency as a percentage.',
      n,
      '用后一营养级的生产量除以前一营养级的生产量，再乘 100。',
      [100 - n, n / 10, 2 * n],
    ],
  ],
  [
    'bio-U4',
    'quadrat',
    '样方估算',
    2,
    (n, k) => [
      '若干随机 0.5 m² 样方中每个样方平均有 ' +
        n +
        ' 株雏菊。估计 ' +
        k * 100 +
        ' m² 的同类草地上有多少株？',
      'Random 0.5 m² quadrats have a mean of ' +
        n +
        ' daisies per quadrat. Estimate the number in ' +
        k * 100 +
        ' m² of similar grassland.',
      n * k * 200,
      '每平方米的估计数量为 ' + 2 * n + ' 株，再乘草地总面积。',
      [100 * n * k, 50 * n * k, n * k * 400],
    ],
  ],
  [
    'bio-U5',
    'rq',
    '呼吸商',
    2,
    (n) => [
      '在相同条件下，一段时间内释放 ' + (60 + n) + ' cm³ CO₂，消耗 100 cm³ O₂。求呼吸商 RQ。',
      'Over the same interval, ' +
        (60 + n) +
        ' cm³ CO₂ is released and 100 cm³ O₂ is used at the same temperature and pressure. Find RQ.',
      (60 + n) / 100,
      'RQ 为二氧化碳释放量除以氧气消耗量。相同条件下可直接用气体体积之比。',
      [(60 - n) / 100, (70 + n) / 100, (50 + n) / 100],
    ],
  ],
  [
    'bio-U5',
    'nerve',
    '神经传导速度',
    2,
    (n) => [
      '神经冲动在 5 ms 内传导了 ' + 5 * n + ' cm。传导速度为多少 m/s？',
      'A nerve impulse travels ' + 5 * n + ' cm in 5 ms. Find the conduction speed in m/s.',
      10 * n,
      '先将厘米换成米，毫秒换成秒，再用距离除以时间。',
      [n, n * 100, n / 10],
    ],
  ],
  [
    'bio-U5',
    'breath',
    '每分钟通气量',
    1,
    (n) => [
      '潮气量为 0.50 dm³，呼吸频率为每分钟 ' + (10 + n) + ' 次。求每分钟通气量（dm³ min⁻¹）。',
      'Tidal volume is 0.50 dm³ and breathing frequency is ' +
        (10 + n) +
        ' per minute. Find minute ventilation in dm³ min⁻¹.',
      (10 + n) / 2,
      '每分钟通气量 = 每次呼吸的气体体积 × 每分钟呼吸次数。',
      [10 + n, 20 + 2 * n, (10 + n) / 4],
    ],
  ],
  [
    'bio-U6',
    'sem',
    '标准误',
    3,
    (n, k) => [
      '样本标准差为 ' +
        fmt((k * n) / 10) +
        '，独立观测值有 ' +
        k * k +
        ' 个。用 s/√N 计算平均值的标准误。',
      'The sample standard deviation is ' +
        fmt((k * n) / 10) +
        ' for ' +
        k * k +
        ' independent observations. Find the standard error of the mean using s/√N.',
      n / 10,
      '观测值数量的平方根为 ' + k + '。将标准差除以 ' + k + '。',
      [(k * n) / 10, (n * k * k) / 10, n / 20],
    ],
  ],
  [
    'bio-U6',
    'index',
    '相关系数',
    3,
    (n) => [
      '5 对无并列秩的数据，其秩差平方和为 ' +
        2 * n +
        '。用 rₛ = 1 − 6Σd²/[N(N²−1)] 求斯皮尔曼秩相关系数。',
      'For 5 paired ranks with no ties, Σd² = ' +
        2 * n +
        '. Use rₛ = 1 − 6Σd²/[N(N²−1)] to calculate Spearman’s coefficient.',
      1 - n / 10,
      '将 N = 5 代入，化简得到 1 − Σd²/20。',
      [n / 10 - 1, 1 - n / 20, 1 - n / 40],
    ],
  ],
  [
    'bio-U6',
    'rate',
    '每单位质量的速率',
    2,
    (n, k) => [
      '一组植物样本总质量为 ' +
        k +
        ' g，10 分钟内净释放 ' +
        fmt((k * n) / 10) +
        ' cm³ 的氧气。每克每分钟净释放多少 cm³？',
      'A ' +
        k +
        ' g plant sample has a net oxygen output of ' +
        fmt((k * n) / 10) +
        ' cm³ in 10 minutes. Find net output in cm³ g⁻¹ min⁻¹.',
      n / 100,
      '用净体积依次除以质量和时间，两个量都要标准化。',
      [n / 10, (n * k) / 100, (n * k) / 10],
    ],
  ],

  [
    'econ-U3',
    'profit',
    '利润',
    1,
    (n, k) => [
      '企业销售 ' + 100 * k + ' 件产品，单价 £' + (n + 10) + '，平均总成本 £10。总利润是多少英镑？',
      'A firm sells ' +
        100 * k +
        ' units at £' +
        (n + 10) +
        ' each. Average total cost is £10. Find total profit in pounds.',
      100 * k * n,
      '利润等于单位利润乘销量。单位利润为售价减平均总成本，即 £' + n + '。',
      [100 * k * (n + 10), 1000 * k, n, 100 * n],
    ],
  ],
  [
    'econ-U3',
    'mc',
    '边际成本',
    2,
    (n) => [
      '产量从 30 件增至 31 件，总成本从 £400 上升至 £' +
        (400 + n) +
        '。第 31 件的边际成本是多少英镑？',
      'Output rises from 30 to 31 units and total cost rises from £400 to £' +
        (400 + n) +
        '. Find the marginal cost of unit 31 in pounds.',
      n,
      '边际成本是多生产一件引起的总成本变化，计算 £' + (400 + n) + ' − £400。',
      [n + 1, n - 1, 2 * n],
    ],
  ],
  [
    'econ-U3',
    'concentration',
    '市场集中度',
    1,
    (n) => [
      '市场份额最大的三家企业分别占 30%、25% 和 ' + (n + 2) + '%。求三家企业集中率（%）。',
      'The three largest firms have market shares of 30%, 25% and ' +
        (n + 2) +
        '%. Find the three-firm concentration ratio as a percentage.',
      57 + n,
      '把前三家企业的市场份额相加。',
      [43 - n, 55 + n, 55, 32 + n],
    ],
  ],
  [
    'econ-U4',
    'terms',
    '贸易条件',
    2,
    (n) => [
      '出口价格指数为 ' +
        (100 + 5 * n) +
        '，进口价格指数为 125。两个指数基期相同，求贸易条件指数（基期 100）。',
      'The export price index is ' +
        (100 + 5 * n) +
        ' and the import price index is 125, both with the same base. Calculate the terms of trade index (base 100).',
      80 + 4 * n,
      '贸易条件指数 = 出口价格指数 ÷ 进口价格指数 × 100。',
      [100 + 5 * n, 100 + 4 * n, 80 + 5 * n],
    ],
  ],
  [
    'econ-U4',
    'currency',
    '汇率',
    1,
    (n) => [
      '汇率为 £1 = US$1.25。一件标价 £' + 4 * n + ' 的产品按此汇率折算为多少美元？不考虑手续费。',
      'At £1 = US$1.25, what is the dollar price of a product costing £' + 4 * n + '? Ignore fees.',
      5 * n,
      '每英镑兑换 1.25 美元，所以英镑价格乘以 1.25。',
      [3.2 * n, 4 * n, 6 * n],
    ],
  ],
  [
    'econ-U4',
    'real',
    '人均实际产出',
    2,
    (n, k) => [
      '某经济体实际 GDP 为 ' +
        n * k +
        ' 十亿美元，人口为 ' +
        k +
        ' 百万人。实际人均 GDP 为多少美元？',
      'An economy has real GDP of US$' +
        n * k +
        ' billion and a population of ' +
        k +
        ' million. Find real GDP per person in US dollars.',
      1000 * n,
      '实际 GDP 除以人口。十亿与百万相差 1000 倍。',
      [n, 100 * n, 1000000 * n],
    ],
  ],
];

export const drillCount = drills.length;
export const variantsPerDrill = 18;
export function generateDrills(): AcademyItem[] {
  const results: AcademyItem[] = [];
  for (const [unit, key, topic, level, build] of drills) {
    const family = 'lab-' + unit + '-' + key;
    for (let n = 2; n < 2 + variantsPerDrill; n++) {
      const k = 2 + ((n * 7) % 5);
      const [zh, en, answer, why, alt = []] = build(n, k);
      const scale = Math.pow(10, Math.floor(Math.log10(Math.max(0.01, Math.abs(answer)))) - 1);
      const options = [
        ...new Set(
          [
            answer,
            ...alt,
            answer + scale,
            answer - scale,
            answer + 2 * scale,
            answer - 2 * scale,
          ].map(fmt),
        ),
      ].slice(0, 4);
      results.push({
        unit,
        id: family + '-' + n,
        family,
        en,
        zh,
        topic,
        level,
        options,
        why: why + ' 结果为 ' + options[0] + '。',
      });
    }
  }
  return results;
}
