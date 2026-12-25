import type { AcademyItem } from './academy.js';

// Original short-form practice for the IAL syllabus. Keep numerical answers
// exact unless the question specifies rounding. The quiz engine shuffles
// choices after drawing a question, so its key is always the first option here.
type Choice = number | string;
type Unit = 'FP1' | 'FP2' | 'FP3' | 'M3' | 'S3';
type Add = (
  slug: string,
  level: 1 | 2 | 3,
  topic: string,
  en: string,
  zh: string,
  choices: [Choice, Choice, Choice, Choice],
  why: string,
) => void;

function gcd(a: number, b: number): number {
  return b ? gcd(b, a % b) : Math.abs(a);
}
function f(n: number, d: number) {
  const g = gcd(n, d);
  return d === g ? String(n / g) : n / g + '/' + d / g;
}
const sq = (x: number) => x * x;
const round = (x: number, d = 3) => Number(x.toFixed(d));
const pow = (k: number) =>
  String(k)
    .split('')
    .map((c) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[+c])
    .join('');
const interval = (a: number, b: number) => '(' + a + ', ' + b + ')';
const halfPi = (n: number) => (n % 2 ? (n === 1 ? 'π/2' : n + 'π/2') : n === 2 ? 'π' : n / 2 + 'π');

function fp1(add: Add, i: number) {
  const n = i + 2,
    m = n + 1,
    r = n + 2;
  add(
    'mod',
    1,
    '复数的模',
    `Find the modulus of ${3 * n} − ${4 * n}i.`,
    `求复数 ${3 * n} − ${4 * n}i 的模。`,
    [5 * n, 7 * n, 25 * n * n, n],
    `|z| = √(${3 * n}² + ${4 * n}²) = ${5 * n}。模是到原点的距离。`,
  );
  add(
    'product',
    1,
    '复数乘法',
    `Find Re[(${n} + 2i)(3 − i)].`,
    `求 (${n} + 2i)(3 − i) 的实部。`,
    [3 * n + 2, 3 * n - 2, 3 * n, 3 * n + 1],
    `实部是 3×${n} − 2i² = ${3 * n + 2}，其中 i² = −1。`,
  );
  add(
    'quotient',
    2,
    '复数除法',
    `Find Im[(${2 * n} + 2i)/(1 − i)].`,
    `求 (${2 * n} + 2i)/(1 − i) 的虚部。`,
    [m, n - 1, 1 - n, 2 * m],
    `分子、分母同乘 1+i，虚部为 (${2 * n}+2)/2 = ${m}。`,
  );
  add(
    'root',
    2,
    '共轭根',
    `A monic quadratic with real coefficients has root ${n} + 3i. What is its constant term?`,
    `首项系数为 1 的实系数二次方程有一根 ${n} + 3i。常数项是多少？`,
    [n * n + 9, n * n - 9, 2 * n, n * n + 3],
    `另一根为 ${n} − 3i。两根乘积为 ${n}² + 3² = ${n * n + 9}。`,
  );
  add(
    'rootsq',
    2,
    '韦达定理',
    `The roots of x² − ${r}x + ${n} = 0 are a, b. Find a² + b².`,
    `x² − ${r}x + ${n} = 0 的根为 a、b。求 a²+b²。`,
    [r * r - 2 * n, r * r + 2 * n, r * r - n, r * r],
    `a²+b² = (a+b)²−2ab = ${r}²−2×${n}。`,
  );
  add(
    'reverseroot',
    2,
    '根的变换',
    `a, b solve 2x² − ${m}x + ${n} = 0. Find 1/a + 1/b.`,
    `a、b 是 2x² − ${m}x + ${n} = 0 的根。求 1/a + 1/b。`,
    [f(m, n), f(n, m), f(-m, n), f(2 * m, n)],
    `(a+b)/(ab) = (${m}/2)/(${n}/2) = ${f(m, n)}。`,
  );
  add(
    'newton',
    2,
    '牛顿迭代',
    `Use one Newton step for x² − ${n * n + 2 * n} = 0, starting at x = ${n}.`,
    `用牛顿法解 x² − ${n * n + 2 * n} = 0。初值为 ${n}，迭代一次后的值是？`,
    [m, n - 1, r, n + 0.5],
    `新值为 x−f(x)/f′(x)。代入得 ${n}−(−${2 * n})/${2 * n} = ${m}。`,
  );
  add(
    'bisect',
    1,
    '二分法',
    `Bisect [${n}, ${n + 4}] once for f(x) = x² − ${m * m + 1}. Which bracket remains?`,
    `对 f(x)=x²−${m * m + 1} 在 [${n}, ${n + 4}] 二分一次，保留哪个区间？`,
    [`[${n}, ${r}]`, `[${r}, ${n + 4}]`, `[${n}, ${m}]`, `[${n + 3}, ${n + 4}]`],
    `中点 ${r} 处为正，左端点 ${n} 处为负。保留有变号的左半区间。`,
  );
  add(
    'linear',
    2,
    '线性插值',
    `f(${n}) = −2 and f(${n + 3}) = 4. Estimate the zero by linear interpolation.`,
    `已知 f(${n})=−2，f(${n + 3})=4。用线性插值估计零点。`,
    [m, r, n + 1.5, n + 0.5],
    `从左端走区间长度的 2/(2+4)，即 ${n} + 3×2/6 = ${m}。`,
  );
  add(
    'focus',
    1,
    '抛物线焦点',
    `Where is the focus of y² = ${4 * n}x?`,
    `抛物线 y² = ${4 * n}x 的焦点是？`,
    [interval(n, 0), interval(0, n), interval(-n, 0), interval(4 * n, 0)],
    `标准式 y²=4ax 的焦点为 (a,0)，故 a=${n}。`,
  );
  add(
    'tangent',
    2,
    '抛物线切线',
    `Find the slope of the tangent to y² = 8x at (${2 * n * n}, ${4 * n}).`,
    `求 y² = 8x 在 (${2 * n * n}, ${4 * n}) 处的切线斜率。`,
    [f(1, n), n, f(-1, n), -n],
    `隐函数求导得 2y y′=8，所以 y′=4/${4 * n}=${f(1, n)}。`,
  );
  add(
    'rectangular',
    2,
    '直角双曲线',
    `On xy = ${n * n}, find the normal gradient at x = ${n * n}.`,
    `在 xy=${n * n} 上，求 x=${n * n} 处的法线斜率。`,
    [n * n, -n * n, f(1, n * n), f(-1, n * n)],
    `y′=−${n * n}/x²=−1/${n * n}。法线斜率是切线斜率的负倒数 ${n * n}。`,
  );
  add(
    'det',
    1,
    '行列式',
    `Find det [[${n}, 2], [−1, 3]].`,
    `求矩阵 [[${n}, 2], [−1, 3]] 的行列式。`,
    [3 * n + 2, 3 * n - 2, 3 * n, 3 * n + 3],
    `ad−bc = 3×${n}−2×(−1) = ${3 * n + 2}。`,
  );
  add(
    'inverse',
    2,
    '逆矩阵',
    `What is the top-right entry of the inverse of [[2, ${n}], [0, 3]]?`,
    `矩阵 [[2, ${n}], [0, 3]] 的逆矩阵右上角元素为多少？`,
    [f(-n, 6), f(n, 6), -n, f(-n, 3)],
    `行列式为 6。右上元素取相反数再除以行列式，得到 ${f(-n, 6)}。`,
  );
  add(
    'rotation',
    1,
    '矩阵变换',
    `Rotate (${n}, −${m}) 90° anticlockwise about the origin. Find its image.`,
    `点 (${n}, −${m}) 绕原点逆时针旋转 90°，求像点。`,
    [interval(m, n), interval(-m, -n), interval(-n, m), interval(n, m)],
    '逆时针旋转 90° 把 (x,y) 映到 (−y,x)。',
  );
  add(
    'composition',
    3,
    '复合变换',
    `Reflect (${n}, ${m}) in y=x, then stretch parallel to the x-axis by factor 2. Find its image.`,
    `将 (${n}, ${m}) 关于 y=x 反射，再沿 x 轴方向拉伸为原来的 2 倍。求像点。`,
    [interval(2 * m, n), interval(m, 2 * n), interval(2 * n, m), interval(n, 2 * m)],
    '先交换 x、y，再将新的横坐标乘 2。复合变换的顺序会影响结果。',
  );
  add(
    'area',
    2,
    '面积伸缩',
    `A triangle of area ${m} is mapped by [[${n}, 1], [0, −2]]. Find the image area.`,
    `面积为 ${m} 的三角形经矩阵 [[${n}, 1], [0, −2]] 变换。求像的面积。`,
    [2 * n * m, -2 * n * m, n * m, 2 * n],
    `面积乘以行列式的绝对值 |−${2 * n}|，得 ${2 * n * m}。`,
  );
  add(
    'powers',
    3,
    '矩阵的幂',
    `For A = [[1, 3], [0, 1]], find the entry in row 1, column 2 of A${pow(n)}.`,
    `A = [[1, 3], [0, 1]]。求 A${pow(n)} 的第 1 行第 2 列元素。`,
    [3 * n, 3 ** n, 3 + n, n],
    `右乘一次 A，右上角就增加 3。从单位矩阵开始，${n} 次后为 ${3 * n}。`,
  );
  add(
    'square',
    2,
    '平方和',
    `Evaluate 1² + 2² + … + ${r}².`,
    `计算 1² + 2² + … + ${r}²。`,
    [
      (r * (r + 1) * (2 * r + 1)) / 6,
      (r * (r + 1)) / 2,
      sq((r * (r + 1)) / 2),
      (r * (r + 1) * (2 * r + 1)) / 3,
    ],
    `平方和为 n(n+1)(2n+1)/6。取 n=${r}。`,
  );
  add(
    'cube',
    2,
    '立方和',
    `Find the sum of k³ for 1 ≤ k ≤ ${r}, k an integer.`,
    `求整数 k 从 1 到 ${r} 的 k³ 之和。`,
    [sq((r * (r + 1)) / 2), r ** 3, (r * (r + 1) * (2 * r + 1)) / 6, sq((r * (r - 1)) / 2)],
    `立方和等于自然数之和的平方，即 [${r}×${r + 1}/2]²。`,
  );
  add(
    'mixed',
    3,
    '拆分求和',
    `Evaluate the sum of k(k+1) for integers k from 1 to ${m}.`,
    `对整数 k 从 1 到 ${m} 求 k(k+1) 的和。`,
    [(m * r * (r + 1)) / 3, (m * r) / 2, (m * r * (r + 1)) / 6, (m * r * (2 * m + 1)) / 6],
    `拆为 ∑k²+∑k，化简为 n(n+1)(n+2)/3，取 n=${m}。`,
  );
  add(
    'induction',
    3,
    '数学归纳法',
    `Let T(k) = ${n}ᵏ − 1. What is T(k+1) − ${n}T(k)?`,
    `设 T(k)=${n}ᵏ−1。用归纳法时，T(k+1)−${n}T(k) 等于多少？`,
    [n - 1, m, 1 - n, n],
    `展开后 ${n} 的 k+1 次幂相消，只剩 ${n}−1。`,
  );
  add(
    'argand',
    1,
    '阿根图',
    `Which complex number is the reflection of ${m} − ${n}i in the imaginary axis?`,
    `复数 ${m} − ${n}i 关于虚轴对称的点表示哪个复数？`,
    [`−${m} − ${n}i`, `${m} + ${n}i`, `−${m} + ${n}i`, `${n} − ${m}i`],
    '关于虚轴反射，实部变号，虚部不变。',
  );
  add(
    'singular',
    1,
    '奇异矩阵',
    `For which k is [[${n}, 2], [${3 * n * n}, k]] singular?`,
    `k 取何值时矩阵 [[${n}, 2], [${3 * n * n}, k]] 不可逆？`,
    [6 * n, 3 * n, -6 * n, 6 * n * n],
    `令行列式 ${n}k − ${6 * n * n} = 0，得 k=${6 * n}。`,
  );
}

function fp2(add: Add, i: number) {
  const n = i + 2,
    m = n + 1,
    r = n + 2,
    a = 2 * n;
  add(
    'rational',
    2,
    '分式不等式',
    `Solve (x−${n})/(x+${m}) < 0.`,
    `解不等式 (x−${n})/(x+${m}) < 0。`,
    [`−${m} < x < ${n}`, `x < −${m} or x > ${n}`, `−${m} ≤ x ≤ ${n}`, `−${n} < x < ${m}`],
    `符号在 −${m} 和 ${n} 处改变。中间区间分子分母异号，两端均排除。`,
  );
  add(
    'absolute',
    1,
    '绝对值不等式',
    `Find the least integer x satisfying |x − ${3 * n}| < ${n}.`,
    `满足 |x − ${3 * n}| < ${n} 的最小整数 x 是多少？`,
    [a + 1, a, a - 1, 4 * n - 1],
    `${a} < x < ${4 * n}，严格不等式排除 ${a}。`,
  );
  add(
    'quotient',
    3,
    '分式符号',
    `Solve 1/(x − ${n}) ≥ 1.`,
    `解不等式 1/(x − ${n}) ≥ 1。`,
    [`${n} < x ≤ ${m}`, `x ≤ ${m}`, `${n} ≤ x < ${m}`, `x ≥ ${m}`],
    `先要求 x−${n} 为正，此时同乘分母，得 0 < x−${n} ≤ 1。`,
  );
  add(
    'telescope',
    2,
    '差分求和',
    `Sum 1/[k(k+1)] from k=1 to k=${r}.`,
    `求 k 从 1 到 ${r} 的 1/[k(k+1)] 之和。`,
    [f(r, r + 1), f(1, r + 1), f(r - 1, r), f(r + 1, r)],
    `1/k−1/(k+1) 逐项抵消，剩 1−1/${r + 1}。`,
  );
  add(
    'tail',
    3,
    '无穷级数',
    `Sum 1/[k(k+2)] from k=${n} to infinity.`,
    `求 k 从 ${n} 到无穷的 1/[k(k+2)] 之和。`,
    [f(2 * n + 1, 2 * n * m), f(1, n), f(2 * n + 1, n * m), f(1, 2 * n * m)],
    `拆为 [1/k−1/(k+2)]/2。仅余最初两项 (1/${n}+1/${m})/2。`,
  );
  add(
    'circle',
    1,
    '复平面轨迹',
    `The locus |z − ${n} + ${m}i| = 3 is a circle. Find its centre.`,
    `轨迹 |z − ${n} + ${m}i| = 3 的圆心坐标是？`,
    [interval(n, -m), interval(-n, m), interval(n, m), interval(-n, -m)],
    `写成 |z−(${n}−${m}i)|=3，括号内的复数表示圆心。`,
  );
  add(
    'bisector',
    2,
    '复平面中垂线',
    `If |z − ${2 * n}| = |z + 2|, find Re z.`,
    `若 |z − ${2 * n}| = |z + 2|，求 z 的实部。`,
    [n - 1, m, 1 - n, 2 * n],
    `到实轴上 ${2 * n} 和 −2 两点等距，实部为两者的平均数。`,
  );
  add(
    'moivre',
    1,
    '棣莫弗定理',
    `z = 2(cos θ + i sin θ). Find the modulus of z${pow(n)}.`,
    `z = 2(cos θ + i sin θ)，求 z${pow(n)} 的模。`,
    [2 ** n, 2 ** (n - 1), 2 ** (n + 1), f(1, 2 ** n)],
    `乘方时模也乘方，故 |z| 的 ${n} 次方为 ${2 ** n}。`,
  );
  add(
    'angles',
    2,
    '复数方根',
    `How many distinct roots of z${pow(2 * m)} = 1 lie strictly above the real axis?`,
    `方程 z${pow(2 * m)} = 1 有多少个不同的根严格位于实轴上方？`,
    [n, m, 2 * n, 2 * m],
    `${2 * m} 个单位根中 ±1 在实轴上，其余共轭成对，上方有 (${2 * m}−2)/2 个。`,
  );
  add(
    'rootarg',
    3,
    '主辐角',
    `Find the smallest positive argument of a root of z${pow(n)} = −1, in radians.`,
    `求 z${pow(n)} = −1 的根中最小的正辐角，单位为弧度。`,
    [`π/${n}`, `2π/${n}`, `π/${a}`, `π/${m}`],
    `根的辐角为 (π+2kπ)/${n}。最小正值取 k=0。`,
  );
  add(
    'factor',
    1,
    '积分因子',
    `For x > 0, choose an integrating factor for y′ + (${n}/x)y = x.`,
    `x > 0 时，求 y′ + (${n}/x)y = x 的一个积分因子。`,
    [`x${pow(n)}`, `1/x${pow(n)}`, `e^(${n}x)`, `x${pow(m)}`],
    `积分因子为 exp(∫${n}/x dx) = exp(${n} ln x) = x${pow(n)}。`,
  );
  add(
    'first',
    2,
    '一阶微分方程',
    `For y′ + ${n}y = ${n * r}, what is the constant solution?`,
    `y′ + ${n}y = ${n * r} 的常数解为多少？`,
    [r, n, -r, n * r],
    `常数解满足 y′=0，所以 y=${n * r}/${n}=${r}。`,
  );
  add(
    'initial',
    3,
    '一阶初值问题',
    `y′ + y = ${a}, y(0) = 0. Find y(ln 2).`,
    `y′+y=${a}，y(0)=0。求 y(ln 2)。`,
    [n, a, 3 * n, -n],
    `通解为 ${a}+Ce^(−x)。初值得 C=−${a}，代入 e^(−ln 2)=1/2。`,
  );
  add(
    'repeated',
    2,
    '特征方程重根',
    `For y″ − ${a}y′ + ${n * n}y = 0, which solution is independent of exp(${n}x)?`,
    `方程 y″ − ${a}y′ + ${n * n}y = 0 的哪个解与 exp(${n}x) 线性无关？`,
    [`x exp(${n}x)`, `2 exp(${n}x)`, `exp(−${n}x)`, `x² exp(${n}x)`],
    `特征根 ${n} 重复两次，第二个独立解为 x exp(${n}x)。`,
  );
  add(
    'second',
    2,
    '振荡解',
    `y″ + ${n * n}y = 0, y(0)=0 and y′(0)=${n * m}. Find the amplitude.`,
    `y″ + ${n * n}y = 0，y(0)=0，y′(0)=${n * m}。求振幅。`,
    [m, n * m, n, n * n],
    `y=A sin(${n}x)，初速度为 ${n}A，故 A=${m}。`,
  );
  add(
    'resonance',
    3,
    '特解试探',
    `For y″ − ${n * n}y = exp(${n}x), which trial particular integral can work? A is a constant.`,
    `y″ − ${n * n}y = exp(${n}x)。A 为常数，下列哪个形式可作为特解？`,
    [`Ax exp(${n}x)`, `A exp(${n}x)`, `Ax exp(−${n}x)`, `A exp(${a}x)`],
    '右边的指数函数已经是齐次解。试探特解时需要额外乘一次 x。',
  );
  add(
    'macexp',
    1,
    '麦克劳林展开',
    `Find the x² coefficient in the Maclaurin series of exp(${m}x).`,
    `求 exp(${m}x) 的麦克劳林展开中 x² 的系数。`,
    [f(m * m, 2), m * m, m, f(m, 2)],
    `二次项为 (${m}x)²/2!，系数为 ${f(m * m, 2)}。`,
  );
  add(
    'maclog',
    2,
    '对数级数',
    `Find the coefficient of x³ in ln(1 − ${n}x) expanded about x=0.`,
    `求 ln(1 − ${n}x) 在 x=0 附近展开的 x³ 系数。`,
    [f(-(n ** 3), 3), f(n ** 3, 3), -(n ** 3), f(-(n ** 3), 6)],
    `ln(1−u) 中三次项为 −u³/3，令 u=${n}x。`,
  );
  add(
    'taylor',
    3,
    '泰勒展开',
    `If f″(${n}) = ${2 * m}, what multiplies (x−${n})² in its Taylor expansion at x=${n}?`,
    `已知 f″(${n})=${2 * m}，在 x=${n} 处泰勒展开，(x−${n})² 的系数是多少？`,
    [m, 2 * m, f(m, 2), -m],
    `二次项系数等于 f″(${n})/2! = ${m}。`,
  );
  add(
    'seriesode',
    3,
    '级数解',
    `y′ = x + y with y(0) = ${n}. Find the x² coefficient of y about x=0.`,
    `y′=x+y，y(0)=${n}。求 y 在 0 处展开的 x² 系数。`,
    [f(m, 2), m, f(n, 2), n],
    `y′(0)=${n}。再求导得 y″=1+y′，所以 y″(0)/2=${f(m, 2)}。`,
  );
  add(
    'polar',
    1,
    '极坐标',
    `Convert (r, θ) = (${a}, π/3) to Cartesian form. Find x.`,
    `将极坐标 (${a}, π/3) 转成直角坐标，求 x。`,
    [n, a, -n, `${n}√3`],
    `x=r cos θ=${a}×1/2=${n}。`,
  );
  add(
    'sector',
    2,
    '极坐标面积',
    `Find the area inside r=${a} between θ=0 and θ=π/2.`,
    `求 r=${a} 内部从 θ=0 到 θ=π/2 的面积。`,
    [`${n * n}π`, `${2 * n * n}π`, `${4 * n * n}π`, `${n}π`],
    `面积为 ∫r² dθ /2 = ${a}² × (π/2)/2 = ${n * n}π。`,
  );
  add(
    'polarcurve',
    2,
    '极坐标曲线',
    `The polar curve r = ${a} cos θ is a circle. Find its radius.`,
    `极坐标曲线 r = ${a} cos θ 是圆。求其半径。`,
    [n, a, n * n + 1, f(n, 2)],
    `两边乘 r 得 x²+y²=${a}x。配方得圆心 (${n},0)，半径 ${n}。`,
  );
  add(
    'polarslope',
    3,
    '极坐标切线',
    `On r = ${n} + θ (radians), find dy/dx at θ = 0.`,
    `对 r=${n}+θ（弧度），求 θ=0 时 dy/dx。`,
    [n, f(1, n), -n, 0],
    `x=r cos θ，y=r sin θ。在 0 处 dx/dθ=1，dy/dθ=${n}。两式相除得斜率。`,
  );
}
function fp3(add: Add, i: number) {
  const n = i + 2,
    m = n + 1,
    r = n + 2;
  add(
    'sinh',
    1,
    '双曲函数定义',
    `Find sinh(ln ${n}).`,
    `求 sinh(ln ${n}) 的值。`,
    [f(n * n - 1, 2 * n), f(n * n + 1, 2 * n), f(n * n - 1, n), f(1 - n * n, 2 * n)],
    `sinh x=(eˣ−e⁻ˣ)/2，所以结果是 (${n}−1/${n})/2。`,
  );
  add(
    'identity',
    1,
    '双曲恒等式',
    `If sinh t = ${n}, find cosh² t.`,
    `已知 sinh t = ${n}，求 cosh² t。`,
    [n * n + 1, n * n - 1, 1 - n * n, 2 * n * n + 1],
    '用恒等式 cosh² t − sinh² t = 1。',
  );
  add(
    'tanh',
    2,
    '双曲正切',
    `Evaluate tanh(ln ${n}).`,
    `计算 tanh(ln ${n})。`,
    [f(n * n - 1, n * n + 1), f(n * n + 1, n * n - 1), f(n - 1, n + 1), f(1 - n * n, n * n + 1)],
    `tanh x = (e²ˣ−1)/(e²ˣ+1)。这里 e²ˣ=${n * n}。`,
  );
  add(
    'inverse',
    2,
    '反双曲函数',
    `If t = arsinh ${n}, what is exp(t)?`,
    `若 t = arsinh ${n}，则 exp(t) 为多少？`,
    [`${n}+√${n * n + 1}`, `${n}+√${n * n - 1}`, `${n}−√${n * n + 1}`, `√${n * n + 1}`],
    `由 eᵗ−e⁻ᵗ=${2 * n} 得关于 eᵗ 的二次方程。舍去负根，选 ${n}+√${n * n + 1}。`,
  );
  add(
    'chain',
    1,
    '双曲函数求导',
    `For y = sinh(${n}x), evaluate y′(0).`,
    `若 y=sinh(${n}x)，求 y′(0)。`,
    [n, 1, 0, n * n],
    `链式法则给出 y′=${n} cosh(${n}x)，且 cosh 0=1。`,
  );
  add(
    'arctan',
    2,
    '反三角函数导数',
    `Find dy/dx at x=1 for y=arctan(${n}x).`,
    `求 y=arctan(${n}x) 在 x=1 时的导数。`,
    [f(n, 1 + n * n), f(1, 1 + n * n), f(n, n * n - 1), f(1 + n * n, n)],
    `y′=${n}/(1+${n * n}x²)。分子来自内层函数求导。`,
  );
  add(
    'arsinh',
    2,
    '反双曲函数求导',
    `For y=arsinh(x/${3 * n}), find y′ when x=${4 * n}.`,
    `y=arsinh(x/${3 * n})，求 x=${4 * n} 时的导数。`,
    [f(1, 5 * n), f(1, 3 * n), f(1, 4 * n), f(3, 5)],
    `y′=1/√(x²+${sq(3 * n)})，代入后分母为 ${5 * n}。`,
  );
  add(
    'ellipse',
    1,
    '椭圆离心率',
    `Find the eccentricity of x²/${n * n + 1} + y²/${n * n} = 1.`,
    `求椭圆 x²/${n * n + 1} + y²/${n * n} = 1 的离心率。`,
    [`1/√${n * n + 1}`, f(1, n), `${n}/√${n * n + 1}`, `√${n * n + 1}`],
    `c²=a²−b²=1。长半轴 a=√${n * n + 1}，离心率 e=c/a。`,
  );
  add(
    'hyperbola',
    1,
    '双曲线渐近线',
    `Find the positive asymptote gradient of x²/${n * n} − y²/${m * m} = 1.`,
    `求双曲线 x²/${n * n} − y²/${m * m} = 1 的渐近线中为正的斜率。`,
    [f(m, n), f(n, m), f(m * m, n * n), f(n * m, 1)],
    `将等式右端换成 0，得到渐近线 y=±(${m}/${n})x。`,
  );
  add(
    'ellipse-tangent',
    3,
    '椭圆切线',
    `Find the x-intercept of the tangent at (${3 * n},4) to x²/${25 * n * n} + y²/25 = 1.`,
    `椭圆 x²/${25 * n * n} + y²/25 = 1 在 (${3 * n},4) 处的切线与 x 轴交点的横坐标是多少？`,
    [f(25 * n, 3), f(25 * n, 4), 3 * n, 5 * n],
    `将切线方程 3x/(25×${n})+4y/25=1 中的 y 取 0。`,
  );
  add(
    'directrix',
    2,
    '椭圆准线',
    `An ellipse centred at O has semi-major axis ${5 * n} along x and eccentricity 3/5. Find its positive directrix x-value.`,
    `椭圆中心为原点，长半轴沿 x 轴且长 ${5 * n}，离心率为 3/5。求右准线的横坐标。`,
    [f(25 * n, 3), 3 * n, 4 * n, f(3, n * 5)],
    `准线 x=±a/e。正值为 ${5 * n}÷(3/5)。`,
  );
  add(
    'atan-int',
    2,
    '反三角积分',
    `Evaluate the integral of 1/(${n * n}+x²) from 0 to ${n}.`,
    `求 1/(${n * n}+x²) 在区间 [0,${n}] 的定积分。`,
    [`π/${4 * n}`, `π/${2 * n}`, `π/${8 * n}`, `${n}π/4`],
    `原函数为 arctan(x/${n})/${n}。上限给出 π/4，再除以 ${n}。`,
  );
  add(
    'coshint',
    2,
    '双曲积分',
    `Integrate cosh(${n}x) from 0 to (ln 2)/${n}.`,
    `求 cosh(${n}x) 从 0 到 (ln 2)/${n} 的定积分。`,
    [f(3, 4 * n), f(5, 4 * n), f(3, 4), f(3 * n, 4)],
    `原函数为 sinh(${n}x)/${n}。上限处 sinh(ln 2)=3/4。`,
  );
  add(
    'reduction',
    3,
    '递推积分',
    `I(k) is the integral of sinᵏ x from 0 to π/2. Find I(${r})/I(${n}).`,
    `令 I(k) 为 sinᵏ x 从 0 到 π/2 的定积分。求 I(${r})/I(${n})。`,
    [f(m, r), f(n, m), f(r, m), f(n, r)],
    `分部积分得 I(k)=[(k−1)/k]I(k−2)，这里 k=${r}。`,
  );
  add(
    'arc',
    3,
    '弧长',
    `x=${3 * n} cos t, y=${3 * n} sin t. Find the arc length for 0 ≤ t ≤ 2 radians.`,
    `x=${3 * n} cos t，y=${3 * n} sin t。求 t 从 0 到 2 弧度的弧长。`,
    [6 * n, 3 * n, 9 * n * n, 12 * n],
    `弧长微元为 √[(dx/dt)²+(dy/dt)²]dt=${3 * n}dt。积分区间长度为 2。`,
  );
  add(
    'cross',
    1,
    '向量积',
    `Find the k-component of (${n},1,0) × (2,${m},0).`,
    `求向量积 (${n},1,0) × (2,${m},0) 的第三分量。`,
    [n * m - 2, 2 - n * m, n * m + 2, 0],
    `第三分量为 ${n}×${m} − 1×2，交换两个向量会变号。`,
  );
  add(
    'volume',
    2,
    '混合积',
    `Find the volume of the parallelepiped with edges (${n},0,0), (1,3,0) and (2,1,4).`,
    `以 (${n},0,0)、(1,3,0) 和 (2,1,4) 为棱向量的平行六面体体积是多少？`,
    [12 * n, 2 * n, 7 * n, 6 * n],
    `体积为混合积的绝对值。三角行列式的值为 ${n}×3×4。`,
  );
  add(
    'plane',
    2,
    '点到平面距离',
    `Find the perpendicular distance from O to 2x − y + 2z = ${3 * n}.`,
    `求原点到平面 2x − y + 2z = ${3 * n} 的垂直距离。`,
    [n, 3 * n, f(n, 3), f(3 * n, 5)],
    `法向量 (2,−1,2) 的模为 3，故距离是 ${3 * n}/3。`,
  );
  add(
    'intersection',
    2,
    '直线与平面',
    `The line (x,y,z)=(1,0,2)+t(2,1,1) meets x+y+z=${4 * n + 3}. Find t.`,
    `直线 (x,y,z)=(1,0,2)+t(2,1,1) 与平面 x+y+z=${4 * n + 3} 相交。求 t。`,
    [n, n + 1, -n, 4 * n],
    `将参数式代入平面方程，得到 3+4t=${4 * n + 3}。`,
  );
  add(
    'skew',
    3,
    '异面直线距离',
    `Line L is the x-axis. Line M is parallel to the y-axis through (1,2,${n}). Find their shortest distance.`,
    `L 为 x 轴，M 过 (1,2,${n}) 且平行于 y 轴。求两直线的最短距离。`,
    [n, `√${n * n + 5}`, `√${n * n + 4}`, 0],
    `公垂线平行于 z 轴，在 (1,0,0) 和 (1,0,${n}) 之间。`,
  );
  add(
    'det3',
    1,
    '三阶行列式',
    `Find the determinant of [[${n},1,0],[0,2,1],[1,0,3]].`,
    `计算矩阵 [[${n},1,0],[0,2,1],[1,0,3]] 的行列式。`,
    [6 * n + 1, 6 * n - 1, 6 * n, 6 * n + 3],
    `按第一行展开，得 ${n}×6−1×(−1)=${6 * n + 1}。`,
  );
  add(
    'eigenvector',
    2,
    '特征向量',
    `A=[[${m},1],[1,${m}]]. What eigenvalue belongs to the column vector (1,−1)ᵀ?`,
    `A=[[${m},1],[1,${m}]]。特征向量 (1,−1)ᵀ 对应的特征值是多少？`,
    [n, r, m, -n],
    `矩阵乘法给出 (${n},−${n})ᵀ，恰为原向量的 ${n} 倍。`,
  );
  add(
    'eigenpower',
    3,
    '矩阵对角化',
    `Av=${n}v with v ≠ 0. If (A³ − I)v = kv, find k.`,
    `Av=${n}v，v 非零。若 (A³ − I)v=kv，求 k。`,
    [n ** 3 - 1, n ** 3, (n - 1) ** 3, n ** 3 + 1],
    `连续用三次 Av=${n}v，再减去 v，得 k=${n}³−1。`,
  );
  add(
    'detinverse',
    3,
    '逆矩阵与转置',
    `A is a 3×3 matrix with det A = ${n}. Find det[2(Aᵀ)⁻¹].`,
    `A 为三阶矩阵，det A=${n}。求 det[2(Aᵀ)⁻¹]。`,
    [f(8, n), f(2, n), f(1, 8 * n), 8 * n],
    `转置不改变行列式，求逆取倒数。三阶矩阵乘 2，行列式乘 2³。`,
  );
}
function m3(add: Add, i: number) {
  const n = i + 2,
    m = n + 1,
    r = n + 2;
  const g = 9.8;
  add(
    'vat',
    1,
    '变加速运动',
    `v = ${n}t² + 3 (SI units). Find the acceleration at t=2 s, in m/s².`,
    `按国际单位制，v=${n}t²+3。求 t=2 s 时的加速度（m/s²）。`,
    [4 * n, 4 * n + 3, 2 * n, 8 * n],
    `a=dv/dt=${2 * n}t。代入 t=2 得 ${4 * n} m/s²。`,
  );
  add(
    'ava',
    2,
    '速度与位移',
    `A particle has v = ${n}x for x>0 in SI units. Find a at x=3 m, in m/s².`,
    `质点满足 v=${n}x（国际单位制，x>0）。求 x=3 m 时的加速度（m/s²）。`,
    [3 * n * n, 3 * n, n, 9 * n * n],
    `用 a=v dv/dx=${n * n}x，不能把 dv/dx 直接当作加速度。`,
  );
  add(
    'integrate',
    2,
    '从加速度求速率',
    `In SI units, a = ${n}x and v=1 at x=0. If v>0, find v² at x=2 m, in m²/s².`,
    `按国际单位制，a=${n}x。x=0 时 v=1，且 v>0。求 x=2 m 时的 v²（m²/s²）。`,
    [1 + 4 * n, 4 * n, 1 + 2 * n, 1 + 8 * n],
    `由 v dv=${n}x dx 得 v²=1+${n}x²，代入 x=2。`,
  );
  add(
    'resistance',
    3,
    '速度相关阻力',
    `A ${n} kg particle has a constant thrust of ${6 * n} N and resistance 3v N, where v is in m/s. Find the terminal speed in m/s.`,
    `质量 ${n} kg 的质点受恒定推力 ${6 * n} N 和阻力 3v N，v 以 m/s 计。求终极速率（m/s）。`,
    [2 * n, 6 * n, 3 * n, 2 * n + 1],
    `终端速度处合力为零，3v=${6 * n}。`,
  );
  add(
    'string',
    1,
    '弹性细绳',
    `An elastic string has natural length 2 m and modulus ${10 * n} N. At length 2.4 m, find its tension in N.`,
    `弹性绳原长 2 m，弹性模量 ${10 * n} N。拉长至 2.4 m 时，张力为多少 N？`,
    [2 * n, 4 * n, 12 * n, n],
    `伸长量为 0.4 m。张力 T=λx/l=${10 * n}×0.4/2。`,
  );
  add(
    'compression',
    1,
    '弹簧压缩',
    `A light spring of natural length 0.5 m and modulus ${5 * n} N is compressed to 0.4 m. Find its thrust in N.`,
    `轻弹簧原长 0.5 m，弹性模量 ${5 * n} N，压缩到 0.4 m。求弹力大小（N）。`,
    [n, 4 * n, 5 * n, 0],
    `弹簧受压也能施力，大小为 ${5 * n}×(0.5−0.4)/0.5。`,
  );
  add(
    'strain',
    2,
    '弹性势能',
    `A spring of stiffness ${50 * n} N/m is stretched by 0.2 m. Find its stored energy in J.`,
    `劲度系数 ${50 * n} N/m 的弹簧伸长 0.2 m。储存了多少 J 的弹性势能？`,
    [n, 2 * n, 10 * n, 5 * n],
    `弹性势能为 kx²/2=${50 * n}×0.2²/2。`,
  );
  add(
    'work',
    2,
    '弹力做功',
    `A spring of stiffness ${8 * n} N/m changes extension from 0.5 m to 1 m. Find the increase in elastic energy, in J.`,
    `劲度系数为 ${8 * n} N/m 的弹簧，伸长量从 0.5 m 增至 1 m。弹性势能增加多少 J？`,
    [3 * n, n, 4 * n, 6 * n],
    `能量差为 k(1²−0.5²)/2=${3 * n} J。要先平方再作差。`,
  );
  add(
    'equilibrium',
    2,
    '竖直弹簧',
    `A ${n} kg mass hangs at rest on a vertical spring of stiffness 98 N/m. Use g=9.8 m/s². Find the extension in cm.`,
    `${n} kg 物体静止悬挂于劲度系数 98 N/m 的竖直弹簧。取 g=9.8 m/s²，求伸长量（cm）。`,
    [10 * n, n, 100 * n, round(n / 10)],
    `kx=mg，所以 x=${round(n / 10)} m=${10 * n} cm。`,
  );
  add(
    'omega',
    1,
    '简谐运动判据',
    `A particle obeys a = −${n * n}x, in SI units. Find its angular frequency in rad/s.`,
    `质点满足 a=−${n * n}x（国际单位制）。求角频率（rad/s）。`,
    [n, n * n, -n, f(1, n)],
    `与 a=−ω²x 对比，取正平方根 ω=${n}。`,
  );
  add(
    'period',
    2,
    '弹簧振子',
    `A ${n} kg mass on a smooth table is attached to a spring of stiffness ${n * m * m} N/m. Find its period in s.`,
    `光滑水平面上 ${n} kg 物体与劲度系数 ${n * m * m} N/m 的弹簧相连。求振动周期（s）。`,
    [`2π/${m}`, `π/${m}`, `${2 * m}π`, `2π/${m * m}`],
    `ω=√(k/m)=${m} rad/s，周期为 2π/ω。`,
  );
  add(
    'shm-speed',
    2,
    '简谐运动速率',
    `SHM has amplitude 5 cm and angular frequency ${n} rad/s. Find the speed at displacement 3 cm, in cm/s.`,
    `简谐运动振幅 5 cm，角频率 ${n} rad/s。位移为 3 cm 时速率是多少 cm/s？`,
    [4 * n, 5 * n, 3 * n, 2 * n],
    `v²=ω²(A²−x²)，故速率为 ${n}√(25−9) cm/s。`,
  );
  add(
    'shm-time',
    3,
    '简谐运动时间',
    `x = 8 cos(${n}t) cm, t in s. When does the particle first reach x = 4 cm? Give t in s.`,
    `x=8 cos(${n}t) cm，t 以 s 计。首次到达 x=4 cm 时 t 为多少秒？`,
    [`π/${3 * n}`, `π/${2 * n}`, `π/${6 * n}`, `2π/${3 * n}`],
    `首次满足 cos(${n}t)=1/2 时，${n}t=π/3。`,
  );
  add(
    'energy',
    3,
    '简谐运动能量',
    `In SHM the amplitude is ${m} cm. At displacement ${n} cm, what fraction of the maximum kinetic energy remains?`,
    `简谐运动振幅 ${m} cm。位移 ${n} cm 时，动能是最大动能的几分之几？`,
    [f(m * m - n * n, m * m), f(n * n, m * m), f(n, m), f(1, m)],
    `动能正比于速率的平方。所求比值为 1−(x/A)² = 1−${n * n}/${m * m}。`,
  );
  add(
    'radial',
    1,
    '向心加速度',
    `Speed is ${3 * n} m/s on a circle of radius ${n} m. Find the radial acceleration in m/s².`,
    `物体沿半径 ${n} m 的圆运动，速率 ${3 * n} m/s。求向心加速度（m/s²）。`,
    [9 * n, 3 * n, 9 * n * n, 3],
    `向心加速度 v²/r=${3 * n}²/${n}。`,
  );
  add(
    'rate',
    1,
    '角速度',
    `A wheel makes ${n} complete revolutions in 4 s at constant speed. Find its angular speed in rad/s.`,
    `车轮匀速旋转，4 s 内转过 ${n} 整圈。求角速度（rad/s）。`,
    [halfPi(n), `${2 * n}π`, `${n}π`, `${n}π/4`],
    `每圈是 2π 弧度，角速度为 2π×${n}/4。`,
  );
  add(
    'conical',
    3,
    '圆锥摆',
    `A conical pendulum has bob mass ${n} kg. The string makes 60° with the vertical. Use g=9.8 m/s². Find the tension in N.`,
    `圆锥摆摆球质量 ${n} kg，绳与竖直方向成 60°。取 g=9.8 m/s²，求张力（N）。`,
    [round(2 * g * n), round(g * n), round((g * n) / 2), round(3 * g * n)],
    `竖直方向平衡，T cos 60°=mg，故 T=2mg=${round(2 * g * n)} N。`,
  );
  add(
    'bank',
    3,
    '倾斜弯道',
    `A smooth track is banked at angle θ. A car follows a horizontal circle of radius 10 m at ${7 * n} m/s. Use g=9.8 m/s². Find tan θ.`,
    `光滑弯道倾角为 θ，车以 ${7 * n} m/s 沿半径 10 m 的水平圆运动。取 g=9.8 m/s²，求 tan θ。`,
    [f(n * n, 2), f(2, n * n), n * n, f(n, 2)],
    `支持力的水平分量提供向心力，竖直分量平衡重力。相除得 tan θ=v²/(rg)=${f(n * n, 2)}。`,
  );
  add(
    'top',
    2,
    '竖直圆周最高点',
    `A bob on a light string moves in a vertical circle of radius ${n} m. At the top T=0. Find v² in m²/s² if g=9.8 m/s².`,
    `小球用轻绳系住，在半径 ${n} m 的竖直圆周上运动。最高点绳张力恰为零。取 g=9.8 m/s²，求 v²（m²/s²）。`,
    [round(g * n), round(2 * g * n), round(5 * g * n), 0],
    `最高点只有重力提供向心力。mg=mv²/r，所以 v²=gr。`,
  );
  add(
    'bottom',
    3,
    '圆周运动临界条件',
    `A bob on a string just completes a vertical circle of radius ${n} m without going slack. Find v² at the bottom in m²/s². Use g=9.8 m/s².`,
    `绳系小球恰好能沿半径 ${n} m 的竖直圆周转一整圈。取 g=9.8 m/s²，忽略阻力，求最低点 v²（m²/s²）。`,
    [49 * n, round(4 * g * n), round(g * n), round(2 * g * n)],
    `最高点 v²=gr。下降 2r 后速率平方增加 4gr，因此最低点为 5gr。`,
  );
  add(
    'cone',
    1,
    '圆锥质心',
    `A uniform solid right circular cone has height ${4 * n} cm. How far is its centre of mass from the base, in cm?`,
    `均匀实心直圆锥高 ${4 * n} cm。质心到底面的距离是多少 cm？`,
    [n, 3 * n, 2 * n, f(4 * n, 3)],
    `均匀实心圆锥的质心距底面 h/4，距顶点 3h/4。`,
  );
  add(
    'lamina',
    2,
    '组合质心',
    `Two parts of a lamina have masses 1 and 3 kg, with centroids at x=0 and x=${4 * n} cm. Find the combined x-coordinate in cm.`,
    `薄片两部分质量为 1 kg 和 3 kg，质心横坐标分别为 0 和 ${4 * n} cm。求合质心横坐标（cm）。`,
    [3 * n, 2 * n, 4 * n, n],
    `总质量乘质心横坐标等于各部分质量矩之和，x̄=(1×0+3×${4 * n})/4。`,
  );
  add(
    'centroid',
    3,
    '积分求质心',
    `A uniform lamina lies between y=x² and the x-axis for 0≤x≤${4 * n}. Find its centroid’s x-coordinate.`,
    `均匀薄片位于 y=x² 和 x 轴之间，0≤x≤${4 * n}。求质心横坐标。`,
    [3 * n, 2 * n, n, f(8 * n, 3)],
    `用竖条，x̄=∫x³dx/∫x²dx，积分上限为 ${4 * n}、下限为 0，故 x̄=3×${4 * n}/4。`,
  );
  add(
    'tipping',
    3,
    '刚体倾倒',
    `A uniform block of height ${m} m stands on a rough slope with base length 1 m along the slope. No slipping occurs. Find tan θ at tipping.`,
    `均匀长方体高 ${m} m，底边沿斜面长 1 m，缓慢增大倾角 θ，不发生滑动。求刚要倾倒时 tan θ。`,
    [f(1, m), m, f(1, 2 * m), f(2, m)],
    `临界时重力作用线通过下缘。tan θ=半底宽/半高=1/${m}。`,
  );
}
function s3(add: Add, i: number) {
  const n = i + 3,
    m = n + 1,
    r = n + 2,
    k = i + 6;
  add(
    'linear-mean',
    1,
    '线性组合的均值',
    `E(X)=${n}, E(Y)=2. Find E(3X−Y+4).`,
    `E(X)=${n}，E(Y)=2。求 E(3X−Y+4)。`,
    [3 * n + 2, 3 * n - 2, 3 * n + 6, 3 * n],
    `期望有线性性质，不要求独立。3×${n}−2+4=${3 * n + 2}。`,
  );
  add(
    'linear-var',
    2,
    '独立变量的方差',
    `X and Y are independent with variances ${n} and 2. Find Var(2X−3Y).`,
    `X、Y 相互独立，方差分别为 ${n} 和 2。求 Var(2X−3Y)。`,
    [4 * n + 18, 4 * n - 18, 4 * n, 4 * n + 6],
    `独立变量线性组合的方差为 2²×${n}+(−3)²×2，负号随平方消失。`,
  );
  add(
    'copies',
    1,
    '独立重复观测',
    `Each of ${n} independent observations has variance 4. What is the variance of their sum?`,
    `有 ${n} 个独立观测值，各自的方差都是 4。它们之和的方差是多少？`,
    [4 * n, 4 * n * n, f(4, n), 2 * n],
    `独立变量相加，方差也相加，故方差为 4×${n}。`,
  );
  add(
    'normal-diff',
    2,
    '正态变量的差',
    `Independent normal variables X and Y have standard deviations ${3 * n} and ${4 * n}. Find the standard deviation of X−Y.`,
    `独立正态变量 X、Y 的标准差分别为 ${3 * n} 和 ${4 * n}。求 X−Y 的标准差。`,
    [5 * n, n, 7 * n, 25 * n * n],
    `先将方差相加，再开平方，得到 √(${3 * n}²+${4 * n}²)=${5 * n}。`,
  );
  add(
    'z',
    3,
    '正态组合标准化',
    `Independent normal X,Y have means ${5 * n},0 and variances 9,16. Find z for X−Y=0.`,
    `独立正态变量 X、Y 的均值为 ${5 * n}、0，方差为 9、16。X−Y 取 0 时对应的标准分数 z 为多少？`,
    [-n, n, f(-n, 5), -5 * n],
    `X−Y 均值为 ${5 * n}，标准差为 5。标准化得 (0−${5 * n})/5。`,
  );
  add(
    'strata',
    1,
    '分层抽样',
    `A school of 1000 has a stratum of ${20 * n} pupils. How many should a proportional sample of 100 take from it?`,
    `学校有 1000 人，其中某层有 ${20 * n} 人。按比例分层抽取 100 人，该层应抽几人？`,
    [2 * n, 20 * n, n, 10 * n],
    `该层样本数为 ${20 * n}×100/1000。`,
  );
  add(
    'systematic',
    1,
    '系统抽样',
    `Use systematic sampling to choose 40 items from ${40 * n} ordered items. Find the sampling interval.`,
    `要从有序的 ${40 * n} 个产品中系统抽取 40 个，抽样间隔是多少？`,
    [n, 40, 40 * n, f(1, n)],
    `抽样间隔为总体容量/样本容量，即 ${40 * n}/40。先在首个间隔内随机选起点。`,
  );
  add(
    'unbiased',
    2,
    '无偏估计',
    `An estimator T has E(T)=${n}θ+1 for all θ. Which estimator is unbiased for θ?`,
    `对于所有 θ，统计量 T 满足 E(T)=${n}θ+1。哪个量是 θ 的无偏估计量？`,
    [`(T−1)/${n}`, `T/${n}`, `(T+1)/${n}`, `${n}(T−1)`],
    `先减 1 再除以 ${n}，变换后的期望恰为 θ。`,
  );
  add(
    'variance-est',
    2,
    '总体方差估计',
    `For a random sample of ${m}, the sum of squared deviations from the sample mean is ${n * r}. Estimate population variance without bias.`,
    `容量为 ${m} 的随机样本，各项与样本均值的离差平方和为 ${n * r}。求总体方差的无偏估计值。`,
    [r, f(n * r, m), n * r, n],
    `无偏样本方差的分母为样本量减 1，所以结果为 ${n * r}/${n}。`,
  );
  add(
    'se',
    1,
    '标准误',
    `Population standard deviation is ${5 * n}. Find the standard error of the mean of 25 independent observations.`,
    `总体标准差为 ${5 * n}。求 25 个独立观测值的样本均值的标准误。`,
    [n, 5 * n, f(n, 5), 25 * n * n],
    `标准误为 σ/√N=${5 * n}/5。`,
  );
  add(
    'sample-mean',
    1,
    '样本均值分布',
    `A random sample of ${n} independent values is drawn from a population of variance ${n * m}. Find Var(X̄).`,
    `从方差为 ${n * m} 的总体独立随机抽取 ${n} 个值。求样本均值的方差。`,
    [m, n * m, f(m, n), n],
    `样本均值的方差为 σ²/N=${n * m}/${n}。`,
  );
  add(
    'clt',
    2,
    '中心极限定理',
    `A population has mean 50 and standard deviation ${10 * n}. For 100 independent observations, find the z-score of a sample mean of 52.`,
    `总体均值 50，标准差 ${10 * n}。独立抽样 100 次，样本均值为 52 时的标准分数 z 是多少？`,
    [f(2, n), f(1, 5 * n), f(-2, n), f(n, 2)],
    `均值的标准误为 ${n}，故 z=(52−50)/${n}。`,
  );
  add(
    'ci',
    2,
    '置信区间',
    `For a normal mean, x̄=50 with known standard error ${n}. Find the upper end of a two-sided 95% confidence interval. Use z=1.96.`,
    `估计正态总体均值，样本均值为 50，已知标准误 ${n}。取 z=1.96，求双侧 95% 置信区间的上限。`,
    [round(50 + 1.96 * n), round(50 - 1.96 * n), round(50 + 1.645 * n), 50 + n],
    `上限=样本均值+临界值×标准误，即 50+1.96×${n}。`,
  );
  add(
    'width',
    2,
    '区间宽度',
    `A confidence interval for a normal mean is ${2 * n} units wide. If sample size is quadrupled with σ known and confidence unchanged, find the new width.`,
    `正态均值的置信区间宽 ${2 * n}。总体标准差已知，置信水平不变，样本量变为原来的 4 倍后区间宽度为多少？`,
    [n, 2 * n, f(n, 2), 4 * n],
    `宽度与样本量的平方根成反比，样本量乘 4，宽度减半。`,
  );
  add(
    'size',
    3,
    '最小样本容量',
    `For a normal mean with known σ=${n}, a 95% confidence interval needs half-width ≤ 1. Use z=1.96. Find the minimum sample size.`,
    `估计正态均值，已知 σ=${n}。要求 95% 置信区间半宽不超过 1，取 z=1.96。最小样本容量是多少？`,
    [
      Math.ceil(sq(1.96 * n)),
      Math.floor(sq(1.96 * n)),
      Math.ceil(1.96 * n),
      Math.ceil(sq(3.92 * n)),
    ],
    `由 1.96×${n}/√N ≤ 1 得 N ≥ ${round(sq(1.96 * n), 4)}，样本量须向上取整。`,
  );
  add(
    'test',
    2,
    '单样本均值检验',
    `Test H₀ (μ=20) using x̄=${20 + n}, known σ=10 and N=25. Find the signed z-statistic.`,
    `检验 H₀（μ=20）。已知样本均值 ${20 + n}，σ=10，样本量 25。求带符号的 z 统计量。`,
    [f(n, 2), f(-n, 2), f(n, 10), 2 * n],
    `z=(${20 + n}−20)/(10/√25)=${f(n, 2)}。`,
  );
  add(
    'diffse',
    2,
    '均值差标准误',
    `Two independent sample means have standard errors ${3 * n} and ${4 * n}. Find the standard error of their difference.`,
    `两个独立样本均值的标准误分别为 ${3 * n} 和 ${4 * n}。求均值之差的标准误。`,
    [5 * n, 7 * n, n, 25 * n * n],
    `独立均值之差的方差为两标准误平方之和，再开平方求得 ${5 * n}。`,
  );
  add(
    'twosample',
    3,
    '双样本均值检验',
    `Independent sample means are ${20 + n} and 20 with known standard errors 3 and 4. Under μ₁=μ₂, find z for the first minus the second.`,
    `独立样本的均值为 ${20 + n} 和 20，已知标准误为 3 和 4。若 μ₁=μ₂，求第一组减第二组的 z 统计量。`,
    [f(n, 5), f(n, 7), f(-n, 5), f(n, 25)],
    `差的标准误是 √(3²+4²)=5。原假设下差的均值为 0，故 z=${n}/5。`,
  );
  add(
    'expected',
    1,
    '列联表期望频数',
    `A contingency table has total 200, a row total of ${10 * n} and a column total of 40. Find the expected cell count under independence.`,
    `列联表总频数 200，某行合计 ${10 * n}，某列合计 40。独立假设下对应单元格期望频数为多少？`,
    [2 * n, 5 * n, n, 10 * n],
    `期望频数=行合计×列合计/总频数=${10 * n}×40/200。`,
  );
  add(
    'contingency',
    1,
    '列联表自由度',
    `For a chi-squared independence test on a 3 by ${m} table with all expected counts ≥5, find the degrees of freedom.`,
    `对 3 行 ${m} 列的列联表做独立性卡方检验，各期望频数都至少为 5。求自由度。`,
    [2 * n, 3 * m, n, 2 * m],
    `自由度=(行数−1)(列数−1)=2×${n}。`,
  );
  add(
    'fit',
    3,
    '拟合优度检验',
    `After pooling, there are ${k} classes for a Poisson goodness-of-fit test. The mean was estimated from this sample. Find the degrees of freedom.`,
    `泊松分布拟合优度检验合并后有 ${k} 组，从同一样本估计了均值。求检验自由度。`,
    [k - 2, k - 1, k, k - 3],
    `总频数固定减 1，估计了一个参数再减 1，自由度为 ${k}−2。`,
  );
  add(
    'chisq',
    2,
    '卡方统计量',
    `In a chi-squared test one class has observed count ${25 + 5 * n} and expected count 25. Find its contribution without correction.`,
    `某组观察频数为 ${25 + 5 * n}，期望频数为 25。求其对未校正卡方统计量的贡献。`,
    [n * n, 5 * n * n, 25 * n * n, n],
    `(O−E)²/E = ${5 * n}²/25=${n * n}。`,
  );
  add(
    'spearman',
    3,
    '斯皮尔曼等级相关',
    `For ${k} pairs with no ties, Σd²=2. Calculate Spearman's rank correlation to 3 decimal places.`,
    `有 ${k} 对数据，无并列名次，Σd²=2。求斯皮尔曼等级相关系数（保留三位小数）。`,
    [
      (1 - 12 / (k * (k * k - 1))).toFixed(3),
      (1 - 6 / (k * (k * k - 1))).toFixed(3),
      (12 / (k * (k * k - 1))).toFixed(3),
      (1 - 12 / (k * k)).toFixed(3),
    ],
    `用 rₛ=1−6Σd²/[N(N²−1)]。代入 Σd²=2，N=${k}。`,
  );
  add(
    'ranks',
    2,
    '并列名次',
    `Two tied observations occupy positions ${n} and ${m} in a ranking. What rank is assigned to each?`,
    `有两个观测值并列，占据第 ${n}、${m} 位。每个应取哪个秩？`,
    [n + 0.5, n, m, 2 * n + 1],
    `并列观测值取所占名次的平均数，即 (${n}+${m})/2。`,
  );
}
function concepts(unit: Unit, add: Add) {
  switch (unit) {
    case 'FP1':
      add(
        'conjugate',
        1,
        '共轭复数',
        'For any nonzero complex z, which expression must be positive real?',
        '对任意非零复数 z，哪个式子一定是正实数？',
        ['z × conj(z)', 'z + conj(z)', 'z²', 'z / conj(z)'],
        '复数与共轭复数的乘积是模的平方，非零时严格为正。',
      );
      add(
        'order',
        2,
        '变换的顺序',
        'Matrices act on column vectors. Apply A first, then B. What is the single matrix?',
        '用矩阵作用于列向量，先做变换 A，再做 B。合成矩阵是多少？',
        ['BA', 'AB', 'A+B', 'ABᵀ'],
        '对列向量 v，结果是 B(Av)=(BA)v，先作用的矩阵写在右侧。',
      );
      add(
        'inductive-step',
        2,
        '归纳步骤',
        'After checking P(1), which implication for every integer k ≥ 1 completes a standard induction?',
        '已验证 P(1)。对于每个整数 k≥1，证明哪个命题就能完成常规归纳？',
        ['P(k) ⇒ P(k+1)', 'P(k+1) ⇒ P(k)', 'P(k) ⇒ P(k+2)', 'P(1) ⇒ P(2)'],
        '从任意 k 推到 k+1 才能逐步覆盖所有正整数。仅跨两步会漏掉偶数。',
      );
      add(
        'newton-fail',
        3,
        '数值方法',
        'At a point a with f(a) ≠ 0, which condition prevents a Newton step? Assume f is differentiable.',
        '可微函数满足 f(a)≠0。哪种情况会使牛顿迭代的下一步无定义？',
        ['f′(a)=0', 'f′(a)=1', 'f(a)<0', 'f(a)=f′(a)'],
        '迭代式 a−f(a)/f′(a) 需要非零分母。水平切线不能给出下一个横轴截距。',
      );
      break;
    case 'FP2':
      add(
        'argument',
        2,
        '辐角轨迹',
        'Which point must be excluded from the locus arg(z−2)=π/4? Choose the point where z−2 has no argument.',
        '轨迹 arg(z−2)=π/4 中，哪个点因辐角无定义而必须排除？',
        ['2', '3+i', '4+2i', '5+3i'],
        'z=2 时 z−2 为零，零复数的辐角无定义。',
      );
      add(
        'logdomain',
        2,
        '幂级数收敛',
        'At which x does the Maclaurin series for ln(1+x) diverge?',
        '下列哪个 x 会使 ln(1+x) 的麦克劳林级数发散？',
        ['2', '1/2', '−1/2', '0'],
        '收敛半径为 1。当 x=2 时，各项的绝对值 2ⁿ/n 不趋于零。',
      );
      add(
        'powerpart',
        2,
        '特解形式',
        'For y″+y=3x+2, choose the simplest suitable trial particular integral. A and B are constants.',
        '对 y″+y=3x+2，选择最简单可行的特解试探形式，A、B 是常数。',
        ['Ax+B', 'A', 'Ax²', 'A sin x+B cos x'],
        '右端为一次多项式，Ax+B 代入可匹配。正弦与余弦组成齐次解。',
      );
      add(
        'pole',
        3,
        '极坐标过极点',
        'The cardioid r=2(1+cos θ) passes through the pole at which θ in [0,2π)?',
        '心形线 r=2(1+cos θ) 在 [0,2π) 内哪个 θ 经过极点？',
        ['π', 'π/2', '0', '3π/2'],
        '经过极点需要 r=0，即 cos θ=−1，故 θ=π。',
      );
      break;
    case 'FP3':
      add(
        'acosh',
        1,
        '反双曲函数定义域',
        'What is the real domain of arcosh x?',
        '实函数 arcosh x 的定义域是什么？',
        ['x ≥ 1', 'x > 0', '−1 < x < 1', 'x ∈ ℝ'],
        '实数 t 满足 cosh t ≥ 1。cosh 0=1，端点包含在内。',
      );
      add(
        'crosszero',
        1,
        '向量平行',
        'Nonzero vectors a and b are parallel. Which quantity must be zero?',
        '非零向量 a、b 平行。哪个量必为零？',
        ['|a × b|', 'a · b', '|a| + |b|', '|a| |b|'],
        '向量积的模为 |a||b| sin θ。同向或反向时正弦都为零。',
      );
      add(
        'transpose',
        2,
        '转置与求逆',
        'A and B are invertible square matrices of equal order. Simplify (ABᵀ)⁻¹.',
        'A、B 是同阶可逆方阵，化简 (ABᵀ)⁻¹。',
        ['(B⁻¹)ᵀ A⁻¹', 'A⁻¹ (B⁻¹)ᵀ', 'Bᵀ A⁻¹', '(A⁻¹)ᵀ B⁻¹'],
        '乘积求逆要倒序。B 的转置的逆等于 B 的逆的转置。',
      );
      add(
        'orthogonal',
        3,
        '正交对角化',
        'u and v are eigenvectors for distinct eigenvalues of a real symmetric matrix. What must hold?',
        '实对称矩阵的两个不同特征值对应的特征向量为 u、v。哪个等式一定成立？',
        ['u · v = 0', 'u = v', '|u| = |v|', 'u · v = 1'],
        '实对称矩阵的不同特征值对应的特征向量互相正交，长度无需相同。',
      );
      break;
    case 'M3':
      add(
        'slack',
        1,
        '绳与弹簧',
        'An elastic string of natural length 1 m has its ends 0.8 m apart. Find the tension in N.',
        '一根原长 1 m 的弹性绳，两端间距为 0.8 m。求张力（N）。',
        [0, 0.2, 0.8, 1],
        '弹性绳松弛时没有张力。弹簧受压才可能产生推力。',
      );
      add(
        'shm-centre',
        1,
        '平衡位置',
        'In nontrivial SHM, which quantity is zero whenever the particle passes through equilibrium?',
        '非静止简谐运动中，质点每次经过平衡位置时哪个量为零？',
        ['Acceleration 加速度', 'Speed 速率', 'Kinetic energy 动能', 'Amplitude 振幅'],
        'a=−ω²x。经过平衡位置时 x=0，此时速率和动能达到最大。',
      );
      add(
        'circle-force',
        2,
        '向心合力',
        'A mass m moves on a smooth horizontal table at speed v in a circle of radius r, held by a horizontal string. Find its tension.',
        '光滑水平桌面上，水平绳牵引质量 m 的物体做半径 r、速率 v 的匀速圆周运动。求张力。',
        ['mv²/r', 'mg + mv²/r', 'mg', 'mv/r²'],
        '重力与支持力竖直平衡。水平绳的张力本身提供向心力。',
      );
      add(
        'suspension',
        2,
        '悬挂平衡',
        'A rigid body hangs freely in stable equilibrium from a fixed point P. Where is its centre of mass?',
        '刚体从定点 P 自由悬挂并处于稳定平衡。质心在哪里？',
        ['Below P 正下方', 'Above P 正上方', 'At P 与 P 重合', 'Left of P 左侧'],
        '重力对支点的力矩为零，且稳定平衡时质心位于支点正下方。',
      );
      break;
    case 'S3':
      add(
        'bias',
        1,
        '抽样偏差',
        'Which change most directly addresses self-selection bias in a voluntary online survey of a school?',
        '学校线上问卷由学生自愿填写。怎样最直接地降低自我选择偏差？',
        [
          'Random roster draw 随机抽名单',
          'More volunteers 增加志愿者',
          'Longer form 加长问卷',
          'Earlier closing 提前截止',
        ],
        '从完整名单随机抽取学生并跟进未应答者，能降低自愿报名造成的偏差。',
      );
      add(
        'causality',
        2,
        '相关与因果',
        'An observational study finds a significant positive Spearman correlation. Which conclusion is supported?',
        '观察性研究发现显著的正斯皮尔曼相关。证据支持哪项结论？',
        [
          'Positive association 正关联',
          'X causes Y 因果关系',
          'Perfect fit 完全拟合',
          'Independence 相互独立',
        ],
        '等级相关检验提供单调关联的证据，单凭相关性无法断定因果关系。',
      );
      add(
        'pool',
        2,
        '合并组别',
        'In a chi-squared goodness-of-fit test an ordered category has expected count 2. What should you usually do before computing the statistic?',
        '拟合优度卡方检验中某有序组的期望频数仅为 2。计算前通常应怎样处理？',
        [
          'Pool groups 合并相邻组',
          'Drop data 删除观测',
          'Set it to 5 改成 5',
          'Double counts 频数翻倍',
        ],
        '与合适的相邻组一起合并观察、期望频数，随后按合并后的组数确定自由度。',
      );
      add(
        'tails',
        3,
        '双尾检验',
        'For a two-sided normal mean test at 5%, what probability is assigned to each critical tail under H₀?',
        '对正态总体均值做显著性水平 5% 的双尾检验，H₀ 成立时每个拒绝尾部的概率是多少？',
        ['0.025', '0.05', '0.95', '0.975'],
        '左右对称的双尾检验将总显著性水平 0.05 平分到两端。',
      );
  }
}
export function furtherMaths() {
  const output: AcademyItem[] = [];
  for (const [unit, build] of [
    ['FP1', fp1],
    ['FP2', fp2],
    ['FP3', fp3],
    ['M3', m3],
    ['S3', s3],
  ] as const) {
    const create =
      (index: number): Add =>
      (slug, level, topic, en, zh, choices, why) => {
        const family = 'further-' + unit + '-' + slug;
        const options = choices.map(String);
        output.push({
          id: family + '-' + index,
          unit: 'fm-' + unit,
          family,
          level,
          topic,
          en,
          zh,
          options,
          why,
        });
      };
    for (let i = 0; i < 10; i++) build(create(i + 1), i);
    concepts(unit, create(0));
  }
  return output;
}
