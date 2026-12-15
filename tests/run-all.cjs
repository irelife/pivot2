/* ★ 検査をまとめて走らせる係
 *
 *   使いかた：
 *     node tests/run-all.cjs              … このリポジトリを検査します
 *     node tests/run-all.cjs /別の/場所    … よその場所を検査します
 *
 *   1件でも失敗したら、終了コード 1 で終わります。
 *   GitHub Actions は、これを見て「赤」にします。
 */
const { execFileSync } = require('child_process');
const path = require('path');

/* ★ playwright が「端末全体」にだけ入っているときでも、検査が動くようにします。
 *
 *  tests/ の下に node_modules を置いていない端末では、
 *  playwright も playwright-core も見つからず、
 *  17件が17件とも「合格0」で落ちていました。
 *  中身の不具合ではなく、置き場所の問題です。
 *
 *  node が既定で見る場所に、全体の node_modules を足します。
 *  各検査は子プロセスなので、この環境変数をそのまま引き継ぎます。   */
(function(){
  try{ require.resolve('playwright'); return; }catch(e){}
  try{ require.resolve('playwright-core'); return; }catch(e){}
  const fs = require('fs');
  const cand = [];
  try{ cand.push(path.join(path.dirname(path.dirname(process.execPath)), 'lib', 'node_modules')); }catch(e){}
  try{ (require('module').globalPaths || []).forEach(function(p){ cand.push(p); }); }catch(e){}
  const add = cand.filter(function(p){
    try{ return !!p && fs.existsSync(path.join(p, 'playwright')); }catch(e){ return false; }
  });
  if(add.length){
    process.env.NODE_PATH = [process.env.NODE_PATH].concat(add).filter(Boolean).join(path.delimiter);
    try{ require('module').Module._initPaths(); }catch(e){}
    console.log('playwright は端末全体の場所から使います: ' + add[0]);
  }else{
    console.log('⚠ playwright が見つかりません。tests/ で  npm i  を実行してください。');
  }
})();

const DIR = path.resolve(process.argv[2] || path.join(__dirname, '..'));

const SUITES = [
  ['tbasic',    '基本の保存（入力が消えない・前に戻らない・端末間で同じ）'],
  ['tsafe',     '件数が減る保存を止める'],
  ['thollow',   '中身だけ空になる保存を止める（物件）'],
  ['thollowct', '中身だけ空になる保存を止める（契約）'],
  ['tpart',     '部品ごとの指紋（変わったところだけ送る）'],
  ['tspot',     '区画の同時編集'],
  ['tgap',      '区画を足すとき、欠番を埋める'],
  ['tvpair',    '縦列ペア連動（棟ちがいに写らない）'],
  ['tghost',    '幻の予約さがし（写り込みを見つける）'],
  ['tcache',    'クラウドに届いていないのを見破る'],
  ['tunsent',   '未送信の知らせと、自動の送り直し'],
  ['tnofb',     'クラウドが使えないときでも動く'],
  ['tblock',    '行き止まりにならない'],
  ['tbox',      '件数を見るための「から箱」が、データとして書かれない'],
  ['tstuck',    '控えが落ちても、Firestore には保存できる（永久に詰まらない）'],
  ['tthin',     '層を減らしても、守りが弱くならない'],
  ['theal',     '中身が空になった手元のデータが、クラウドから戻る'],
  ['tnewver',   '新しい版が出たら、画面が自分で気づく'],
  ['twari',     '30％保証の日割り（画面と LINE で金額が合う）'],
  ['timg',      '画像を、あきらめずに取りにいく'],
  ['tlogo',     '画面まわり'],
  ['tinv',      'マイページへ送る（招待済みの表示／1名だけ送る）'],
  ['tmon',      '毎月の明細をマイページへ（パスワードを作り直さない）'],
  ['torp',      'オーナー様とのやりとり（開閉式・検索）'],
  ['tmatch',    '家賃明細の振り分け（物件名のゆれ・誤送信を止める）'],
  ['tarea',     'PIVOT2 と PIVOT3 のエリア判定が、2つのファイルで食いちがわない'],
  /* ★2026/10/2 追加。この3つは作ったまま一覧に入れ忘れていました。
       一覧に無い検査は、この1本を流しても走りません。つまり
       「ぜんぶ通りました」と出ていても、見ていない場所がありました。 */
  ['tquota',    'きょうの送信枠（1日100通の残りを、押す前に見せる）'],
  ['tkxls',     '駐車場契約書を Excel で出す（PIVOT4 から写した）'],
  ['tprops',    'オーナーカードの「物件名」も、マイページへ送る'],
  ['tver',      '?v= の上げ忘れを捕まえる'],
  /* ★2026/10/4 追加 */
  ['tarea2',    'PIVOT2 は すべてのエリアを扱う（岡山の物件を消さない・除かない）'],
  ['tvac',      '明細から募集中・解約予定を読む（西暦が変わっても止まらない）'],
  ['tocc',      '明細から総戸数を数える（入居率のもとになる数）'],
];

let ngList = [];
console.log('検査する場所: ' + DIR);
console.log('');

for (const [name, what] of SUITES) {
  process.stdout.write('▶ ' + name + '  ' + what + ' … ');
  let out = '';
  let ng = false;
  try {
    out = execFileSync(process.execPath, [path.join(__dirname, name + '.cjs'), DIR],
                       { encoding: 'utf8', timeout: 5 * 60 * 1000 });
  } catch (e) {
    out = (e.stdout || '') + (e.stderr || '');
    ng = true;
  }
  const m = out.match(/PASS=(\d+)\s+.*?FAIL=(\d+)/);
  const pass = m ? Number(m[1]) : 0;
  const fail = m ? Number(m[2]) : -1;
  if (fail !== 0) ng = true;

  console.log(ng ? ('❌ 合格' + pass + ' / 失敗' + (fail < 0 ? '?' : fail))
                 : ('✅ 合格' + pass));
  if (ng) {
    ngList.push(name);
    console.log('--- ' + name + ' の中身 ---');
    console.log(out.split('\n').filter(l => /❌|PASS=|エラー/.test(l)).join('\n'));
    console.log('--- ここまで ---');
  }
}

console.log('');
if (ngList.length === 0) {
  console.log('✅ すべて合格しました。');
  process.exit(0);
}
console.log('❌ 失敗した検査: ' + ngList.join(', '));
process.exit(1);
