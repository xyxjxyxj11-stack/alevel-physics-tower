import { courseInfo } from './courses.js';
import { nextCourse } from './academy.js';
import type { LabEventDef } from './types.js';
import type { SeededRng } from './prng.js';

const missions: Record<string, [string, string][]> = {
  math: [
    ['偏航的测绘艇', '航行记录缺了一段。测绘师在等你校对轨迹。'],
    ['旋转的星门', '两组坐标指向同一扇门，只有一组能带队伍平安通过。'],
    ['失调的计时器', '观测站的两只钟越走越远。找出需要校准的数据。'],
  ],
  fm: [
    ['复平面航标', '两颗信标读数重叠了。找出正确的航向，带舰队离开干扰区。'],
    ['折叠星图', '坐标经过了一次变换。校对星图，恢复中继站的导航。'],
    ['轨道检验', '巡航记录中出现异常。协助领航员复核数据，修正航道。'],
  ],
  physics: [
    ['镜面信标', '灯塔收到了两道相似的信号。值班员需要你核对观测记录。'],
    ['停摆的观测站', '仪表仍在记录，显示屏却熄灭了。用读数找回数据。'],
    ['深空回声', '从回声里挑出可信的测量结果，帮助巡航队修正航向。'],
  ],
  chem: [
    ['晶体档案', '结晶舱的样品标签褪色了。档案员正在核对原始记录。'],
    ['光谱校准', '星尘留下了一组光谱。分析员需要再核对一次数据。'],
    ['旧实验室', '旧站的实验报告散落在地。从记录中找出能用的证据。'],
  ],
  bio: [
    ['穹顶温室', '温室里的幼苗长势不同。生态队送来一份待核对的记录。'],
    ['种子方舟', '巡航员找到了休眠的种子库，需要你解读保存档案。'],
    ['迁徙航线', '候鸟改变了迁徙路线。观察员请求你核对野外记录。'],
  ],
  econ: [
    ['停航的市场', '货船晚到了三天，港口正在重新估算补给价格。'],
    ['港口议会', '两份预算案摆在桌上。商队希望你帮忙判断其中的取舍。'],
    ['边境商队', '新航线开通后，商队需要重新评估贸易计划。'],
  ],
  acc: [
    ['不平的账簿', '补给站的总账与出货记录出现差异。找回遗漏的数字。'],
    ['修理厂结算', '修理厂准备更新设备。先核对账本，再作决定。'],
    ['星港年报', '星港正在编制年报，有一笔交易还需要复核。'],
  ],
};
export function fieldAssignment(scope: string[], used: string[], rng: SeededRng): LabEventDef {
  const course = nextCourse(scope, used, rng);
  const meta = courseInfo.get(course)!;
  const [title, scenario] = rng.pick(missions[meta.subject]!);
  const prize = rng.int(0, 2);
  const deal = [
    { label: '获得遗物', change: { gainRelic: true } },
    { label: '升级一张牌，经费 +35', change: { upgradeRandomCard: true, goldDelta: 35 } },
    { label: '生命上限 +6，回复 14', change: { maxHpDelta: 6, hpDelta: 14 } },
  ][prize]!;
  return {
    id: 'mission-' + course + '-' + prize,
    course,
    title,
    scenario,
    topic: 'quantities_vectors',
    diagramType: 'assignment',
    options: [
      {
        label: '接下委托　·　' + meta.label,
        detail: '答对' + deal.label + '　答错生命 −5',
        requiresQuiz: true,
        onPass: { ...deal.change, resultText: '委托完成，获得谢礼。' },
        onFail: { hpDelta: -5, resultText: '记录仍有偏差，返航途中损耗了能量。' },
      },
      {
        label: '协助整理物资',
        detail: '经费 +20',
        onPass: { goldDelta: 20, resultText: '物资已送到下一站。' },
      },
      {
        label: '在站内休息',
        detail: '回复 8 点生命',
        onPass: { hpDelta: 8, resultText: '队伍已恢复，准备出发。' },
      },
    ],
  };
}
