/* ★★ 家賃明細 オーナー送信：振り分けの検査
 *
 *  2026/12/15 の引き継ぎ（誤送信）を受けた検査です。
 *
 *  何が起きていたか
 *    明細PDF の物件名   「〇〇戸建賃貸 西棟」
 *    オーナー登録の物件名「〇〇戸建賃貸 西」（「棟」がない）
 *    1文字ちがうだけで別物あつかいになり、名前の似た
 *    「別のオーナー」へ振り分けられていました。
 *    取り込むたびに行き先が変わり、宛先メールも本文の宛名も
 *    そちらのオーナーになっていました。
 *
 *  いちばんの原因
 *    宛名を「部分一致」で当てていたことです。
 *    宛名が読めなかったとき（空のとき）、空文字はどの文字列にも
 *    含まれるので、いちばん先に見つかったオーナーに当たります。
 *    これが「取り込むたびに行き先が変わる」の正体でした。
 *
 *  見張ること
 *    ① 「棟」「全角空白」「全角英字」のちがいは、同じ物件として扱う
 *    ② 宛名が読めなくても、よそのオーナーには流さない
 *    ③ 決められないときは「振り分け先なし」で止める（勝手に当てない）
 *    ④ 同じ物件名を2人が名乗っていたら、どちらにも当てない
 *    ⑤ PDFの宛名と送り先の宛名がちがったら、送信を止める
 *
 *  ★ ここに本物のオーナー名・物件名は書きません。
 *    このリポジトリは公開だからです。すべて作り話の名前です。
 */
const path = require('path');
const {chromium}=(function(){ try{ return require('playwright'); }
                              catch(e){ return require('playwright-core'); } })();
const DIR = path.resolve(process.argv[2] || path.join(__dirname, '..'));

let P=0,F=0;
const ok=(n,c,x)=>{ if(c){P++;console.log('  ✅ '+n);} else {F++;console.log('  ❌ '+n+(x!==undefined?('  → '+JSON.stringify(x)):''));} };

(async()=>{
 const b=await chromium.launch({executablePath: process.env.CHROMIUM_PATH || undefined});
 const pg=await b.newPage();
 const errs=[]; pg.on('pageerror',e=>errs.push(String(e.message).slice(0,160)));
 await pg.goto('file://' + path.join(DIR,'tests','tmatch.html'));
 await pg.waitForTimeout(400);

 console.log('\n❶ 道具がある');
 const keys = await pg.evaluate(()=>Object.keys(window.RENT_MATCH||{}));
 ok('★ 振り分けの道具が外から見える', keys.indexOf('pick') >= 0, keys);

 /* ---- 作り話のオーナー3人。
        甲野さんは「西」で登録、PDFは「西棟」で来ます。 ---- */
 const r = await pg.evaluate(()=>{
   const M = window.RENT_MATCH;
   const owners = [
     { name:'甲野', atena:'甲野', email:'a@example.jp',
       properties:['さくら戸建賃貸 西','さくら戸建賃貸 東','みどり戸建'] },
     { name:'甲野田', atena:'甲野田', email:'b@example.jp',
       properties:['あおば荘'] },
     { name:'乙野', atena:'乙野', email:'c@example.jp',
       properties:['かえで荘'] }
   ];
   const idx = M.buildIndex(owners);
   const pick = (property, atena) => {
     const r = M.pick({ property:property, atena:(atena||'') }, idx);
     return { who: r.owner ? r.owner.name : null, why: r.why };
   };
   return {
     keyTou   : M.propKey('さくら戸建賃貸 西棟'),
     keyPlain : M.propKey('さくら戸建賃貸 西'),
     keyWide  : M.propKey('さくら戸建賃貸　西'),      // 全角空白
     keyZen   : M.propKey('あおばＡ棟'),               // 全角Ａ＋棟
     keyGou   : M.propKey('みどり1号棟'),
     kakoE    : M.propKey('かえで荘（東）'),
     kakoW    : M.propKey('かえで荘（西）'),

     tou      : pick('さくら戸建賃貸 西棟'),           // ★ 今回の事故そのもの
     wide     : pick('さくら戸建賃貸　西'),
     plain    : pick('みどり戸建'),
     unknown  : pick('しらない物件'),                   // 宛名なし・物件も未登録
     unknown2 : pick('しらない物件', 'だれか'),         // 宛名も未登録
     byAtena  : pick('どんな物件でも', '乙野'),
     partial  : pick('しらない物件', '甲野田山'),       // 部分一致ねらい
     empty    : pick('しらない物件', '')                // ★ 宛名が読めないとき
   };
 });

 console.log('\n❷ ★★ 物件名を、くらべる形にそろえる');
 ok('★★ 「西棟」と「西」が同じ形になる', r.keyTou === r.keyPlain, { 棟:r.keyTou, 無:r.keyPlain });
 ok('★★ 全角の空白も、取れている', r.keyWide === r.keyPlain, { 全角:r.keyWide, 半角:r.keyPlain });
 ok('★★ 全角のＡと「棟」が、a になる', r.keyZen === 'あおばa', r.keyZen);
 ok('★★ 「1号棟」の「号棟」が取れる', r.keyGou === 'みどり1', r.keyGou);
 /* ★2026/12/15 実データ251件を見て決めました。
      「Silvia（東）」「Silvia（西）」という別の建物が実在します。
      カッコ書きを取ると、この2つが同じ形になり、見分けがつきません。
      だから、カッコ書きは取りません。                              */
 ok('★★ 末尾の「（東）」「（西）」は、取らない（別の建物だから）',
    r.kakoE !== r.kakoW, { 東:r.kakoE, 西:r.kakoW });

 console.log('\n❸ ★★ 「棟」がちがっても、正しいオーナーに届く（今回の事故）');
 ok('★★ 「西棟」→ 甲野さん', r.tou.who === '甲野', r.tou);
 ok('★ そろえて当てた、と分かる', r.tou.why === 'propLoose', r.tou);
 ok('★★ 全角空白ちがいでも、甲野さん', r.wide.who === '甲野', r.wide);
 ok('★ ぴたり一致は、そのまま甲野さん', r.plain.who === '甲野' && r.plain.why === 'prop', r.plain);

 console.log('\n❹ ★★ 分からないときは、よそへ流さない');
 ok('★★ 宛名が読めないとき、だれにも当てない', r.empty.who === null, r.empty);
 ok('★★ そのときの理由は「見つからない」', r.empty.why === 'none', r.empty);
 ok('★★ 知らない物件は、振り分け先なし', r.unknown.who === null, r.unknown);
 ok('★★ 知らない宛名も、振り分け先なし', r.unknown2.who === null, r.unknown2);
 ok('★★ 宛名の部分一致で、別オーナーに流れない', r.partial.who === null, r.partial);
 ok('★ 宛名がぴたり合えば、宛名で決まる', r.byAtena.who === '乙野' && r.byAtena.why === 'atena', r.byAtena);

 console.log('\n❺ ★★ 同じ物件名を2人が名乗っていたら、どちらにも当てない');
 const amb = await pg.evaluate(()=>{
   const M = window.RENT_MATCH;
   /* 甲野さんは「A棟」、乙野さんは「A」で登録しています。
      そろえると どちらも「ふたご荘a」になり、見分けがつきません。
      PDF が「A号棟」で来ると、ぴたり一致する人がいないので、
      そろえた形で探すことになり、2人が候補になります。     */
   const idx = M.buildIndex([
     { name:'甲野', properties:['ふたご荘 A棟'] },
     { name:'乙野', properties:['ふたご荘 A'] }
   ]);
   const r = M.pick({ property:'ふたご荘 A号棟', atena:'' }, idx);
   return { who: r.owner ? r.owner.name : null, why: r.why };
 });
 ok('★★ どちらにも当てない', amb.who === null, amb);
 ok('★★ 理由は「決められない」', amb.why === 'ambiguous', amb);

 /* ★ ぴたり一致する人がいるときは、迷わずその人にします。
      「A棟」で登録した人がいるのに、「A」で登録した別の人へ
      流れてしまっては、意味がありません。                  */
 const exact = await pg.evaluate(()=>{
   const M = window.RENT_MATCH;
   const idx = M.buildIndex([
     { name:'甲野', properties:['ふたご荘 A棟'] },
     { name:'乙野', properties:['ふたご荘 A'] }
   ]);
   const r = M.pick({ property:'ふたご荘 A棟', atena:'' }, idx);
   return { who: r.owner ? r.owner.name : null, why: r.why };
 });
 ok('★★ ぴたり一致が、そろえた一致より強い', exact.who === '甲野' && exact.why === 'prop', exact);

 console.log('\n❻ ★★ 宛名ちがいを見つける');
 const at = await pg.evaluate(()=>{
   const M = window.RENT_MATCH;
   const o = { name:'甲野', atena:'甲野' };
   return {
     same   : M.atenaMismatch('甲野 様', o),
     diff   : M.atenaMismatch('乙野 様', o),
     blank  : M.atenaMismatch('', o),
     noName : M.atenaMismatch('甲野', { name:'', atena:'' })
   };
 });
 ok('★★ 同じ宛名は、ちがわない（様はつけても同じ）', at.same === false, at);
 ok('★★ ちがう宛名は、ちがうと分かる', at.diff === true, at);
 ok('★ PDFに宛名が無いときは、ちがうとは言わない', at.blank === false, at);
 ok('★ 登録に宛名が無いときも、ちがうとは言わない', at.noName === false, at);

 console.log('\n❼ ★★ 送信を止める理由が出る');
 const blk = await pg.evaluate(()=>{
   const M = window.RENT_MATCH;
   return {
     none : M.blockReason({ unmatched:true, why:'none' }),
     amb  : M.blockReason({ unmatched:true, why:'ambiguous' }),
     at   : M.blockReason({ unmatched:false, atenaMismatch:true, pdfAtena:'乙野', atena:'甲野' }),
     okOne: M.blockReason({ unmatched:false, atenaMismatch:false })
   };
 });
 ok('★★ 振り分け先なしは、止める', !!blk.none, blk);
 ok('★★ 決められないときも、止める', !!blk.amb && blk.amb.indexOf('複数') >= 0, blk);
 ok('★★ 宛名ちがいも、止める', !!blk.at && blk.at.indexOf('宛名') >= 0, blk);
 ok('★★ ふつうのときは、止めない', blk.okOne === '', blk);

 console.log('\n❽ ★★ 直すべき物件名の一覧が出る');
 /* 件数だけでは、オーナー一覧のどれを直せばよいか分かりません。
    「振り分け先なし」になった物件名を、重なりなく並べます。    */
 const names = await pg.evaluate(()=>window.RENT_MATCH.unmatchedNames([
   { unmatched:true,  props:[{property:'さくら戸建賃貸 西棟'},{property:'みどり戸建'}] },
   { unmatched:false, props:[{property:'かえで荘'}] },
   { unmatched:true,  props:[{property:'みどり戸建'},{bldNo:'12345'}] }
 ]));
 ok('★★ 振り分け先なしの物件名だけが並ぶ',
    names.indexOf('さくら戸建賃貸 西棟') >= 0 && names.indexOf('かえで荘') < 0, names);
 ok('★★ 同じ名前は1回だけ', names.filter(n=>n==='みどり戸建').length === 1, names);
 ok('★ 物件名が無いときは、建物管理番号で出る', names.indexOf('12345') >= 0, names);

 console.log('\n❿ ★★ 宛名の読み取り（名字が落ちない）');
 /* 2026/12/15 ジゼル。空白入りの名前で名字が落ち、「太郎」だけになっていました。
    前は部分一致で、下の名前が同じ別のオーナーに当たっていた入口です。 */
 const rd = await pg.evaluate(()=>{
   const A = window.RENT_MATCH.atenaOf;
   return {
     sp   : A('甲野 一郎 様'),
     zen  : A('甲野　一郎　様'),
     nosp : A('甲野一郎 様'),
     noma : A('佐々野一郎 様'),
     noma2: A('佐々野 一郎 様'),
     two  : A('奈々 様'),
     corp : A('株式会社かえで 御中'),
     corp2: A('かえで株式会社 御中'),
     lbl  : A('オーナー名：甲野 一郎 様'),
     none : A('収支報告書'),
     one  : A('甲 様')
   };
 });
 ok('★★ 「甲野 一郎 様」を名字ごと読む', rd.sp === '甲野 一郎 様', rd);
 ok('★★ 全角空白でも名字ごと読む', rd.zen === '甲野 一郎 様', rd);
 ok('★ 空白なしはそのまま', rd.nosp === '甲野一郎 様', rd);
 ok('★★ 「々」の入った名字が切れない', rd.noma === '佐々野一郎 様' && rd.noma2 === '佐々野 一郎 様', rd);
 ok('★ 「奈々 様」も読める', rd.two === '奈々 様', rd);
 ok('★ 会社名は今まで通り', rd.corp === '株式会社かえで 御中' && rd.corp2 === 'かえで株式会社 御中', rd);
 ok('★ 見出しのコロンの後ろだけを読む', rd.lbl === '甲野 一郎 様', rd);
 ok('★ 宛名が無ければ空', rd.none === '', rd);
 ok('★ 1文字だけは宛名にしない', rd.one === '', rd);

 const flow = await pg.evaluate(()=>{
   const M = window.RENT_MATCH;
   const owners = [
     { name:'甲野一郎', atena:'甲野 一郎 様', properties:['さくら荘'] },
     { name:'乙野一郎', atena:'乙野 一郎 様', properties:['かえで荘'] }
   ];
   const idx = M.buildIndex(owners);
   const at = M.atenaOf('甲野 一郎 様');
   const r = M.pick({ property:'さくら荘', atena: at }, idx);
   return { who: r.owner ? r.owner.name : null, why: r.why,
            mis: M.atenaMismatch(at, r.owner) };
 });
 ok('★★ 読んだ宛名で、本人に当たる', flow.who === '甲野一郎' && flow.why === 'atena', flow);
 ok('★★ 本人なら「宛名ちがい」で止まらない', flow.mis === false, flow);

 console.log('\n❾ 画面のエラー');
 ok('★ エラーなし', errs.length === 0, errs);

 await b.close();
 console.log('\nPASS='+P+'  FAIL='+F);
 process.exit(F?1:0);
})();
