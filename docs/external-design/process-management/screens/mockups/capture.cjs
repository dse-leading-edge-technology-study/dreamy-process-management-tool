const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
const { screens, navigation, layouts, workControls } = require('./screens.js');

const base = pathToFileURL(path.join(__dirname, 'prototype.html')).href;
const png = name => path.join(__dirname, `${name}.png`);
const shot = (name, text) => `![${text}](mockups/${name}.png)`;
const mdCell = value => String(value ?? '').replaceAll('|','\\|');
const table = (header, rows) => [header, header.map(() => '---'), ...rows].map(row => `| ${row.map(mdCell).join(' | ')} |`).join('\n');
const destination = item => item[4] ? `[${screens[item[4]].title}](#mock-${item[4]})` : (item[3] || '画面内');
const actionTable = (actions, where = destination) => table(
  ['番号','クリック箇所','動作・結果','遷移先／表示先'],
  actions.map(item => [item[0], item[1], item[2], where(item)])
);

function renderGuide() {
  const doc = [
    '# 汎用工程管理システム 画面イメージ・操作仕様',
    '## 概要',
    '状態: 草案。[画面設計書](SCR-001-workspace.md) の付録。画像は架空データを使ったブラウザー撮影であり、実装済み画面ではない。番号を対応表で引くと、クリック後の結果・遷移先・入力条件を確認できる。`I` 番号は各画面内で読み替える。[操作できるモック](mockups/prototype.html) は保存、外部送信、認証を行わず、一部の画面内操作は説明ダイアログで代用する。',
    '入力表の「仕様」は決定済みの規定値、「画面案」は設計上の候補、「設定依存」は種別・属性・承認などの設定に従う。「表示例」の入力値は規定値ではない。操作ボタンは権限と導入段階に応じて表示・無効化し、画像中の操作を全利用者に許可するわけではない。',
    '## 画面索引',
    Object.entries(screens).map(([id,s]) => `- [${s.title}](#mock-${id})`).join('\n'),
    '## 共通メニュー',
    actionTable([['N00','メニューを開閉','サイドバーだけを開閉し、表示中の内容と操作状態を保持する。','画面内'],...navigation]),
    'サインイン後は右上に本人写真を表示し、取得できない場合はイニシャル等に切り替える。表は縞表示とし、表内をスクロールしても列見出しを表示する。検索・操作部はスクロール領域の外に置く。',
    '現在の案件を必要とするメニューは、対象案件が選ばれていない場合は案件一覧から選ぶ。権限不足・認証切れ・変更競合は[共通外部設計](../common.md)を参照。確認や説明のダイアログで「閉じる」を選ぶと元の画面に戻り、その操作だけでは確定しない。'
  ];
  for (const [id,s] of Object.entries(screens)) {
    doc.push(`<a name="mock-${id}"></a>\n\n## ${s.title}`, `${s.desc}　**入口**: \`${s.path}\``, shot(id,s.title));
    if (id === 'work') {
      doc.push('### 4 つの表示モード', actionTable(layouts, () => '統合画面内'),
        '[上下分割の画像](mockups/work-stack.png) ／ [工程一覧のみの画像](mockups/work-list.png) ／ [ガントのみの画像](mockups/work-gantt.png)',
        '### 工程一覧・ガントのクリック箇所', actionTable(workControls),
        '[案件横断（閲覧専用）の画像](mockups/work-cross.png) ／ [担当ガントの画像](mockups/work-assigned.png)');
    } else {
      if (s.fields?.length) doc.push('### 入力項目', table(
        ['番号','項目','必須区分','規定値・初期表示','条件・補足'],
        s.fields.map(([code,label,requirement,,,initial,note]) => [code,label,requirement,initial,note])
      ));
      if (s.actions?.length) doc.push('### 操作と遷移', actionTable(s.actions));
    }
  }
  doc.push('## 設定で決まる必須項目・規定値',
    '画面イメージに展開していない設定画面の項目は、次の条件を参照する。個別契約、文字数、添付上限、既定値が未合意の項目は [未決事項](../index.md#open-questions) を参照し、モックの値を採用根拠にしない。',
    table(['操作・設定','入力／必須条件','決定済みの規定値・扱い'],[
      ['属性設定','識別子・型を定義。工程入力時の必須、精度、単位、許容範囲、選択肢、既定値は属性定義を検証する。','検索可が初期値。管理者が属性別に変更可能。'],
      ['生成ルール','公開時に計算式、入力、係数、期待値との試算を確認。エラーのあるルールは公開不可。','工数配分は均等、0.1 時間単位、残差は最後の子工程。テンプレートで変更可。'],
      ['資源・カレンダー','能力の単位を資源別に設定。日別例外では対象日・資源と変更項目を指定。','稼働日に均等按分。同じ単位だけを集計。'],
      ['警告・外部通知','判定条件、対象、宛先、通知時期は設定。外部チャネルを採用する場合だけ接続情報を入力。','画面通知は必須。外部チャネル採用時は 30 秒、3 回（1・5・15 分後）が初期値。'],
      ['承認・版復元','対象と対象版が必要。復元理由、承認者、実績解除の承認要否は対象別設定。','マスタ公開、日程変更、過去版復元は承認前に確定しない。スナップショットは日次が初期値。'],
      ['ファイル出力','対象列またはテンプレートを指定。大量出力ではジョブの完了後に取得。','工程 Excel は 1 万行超で非同期にする設定が初期値。']
    ]));
  fs.writeFileSync(path.join(__dirname,'..','workspace-visual-guide.md'), `${doc.join('\n\n')}\n`);
}

async function main() {
  const browser = await chromium.launch({channel:'msedge'});
  try {
    const page = await browser.newPage({viewport:{width:1440,height:900}});
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const open = async (id, extra='') => {
      await page.goto(`${base}#screen=${id}${extra}`);
      await page.locator('h1').filter({hasText:screens[id].title}).waitFor();
      await page.evaluate(() => document.fonts.ready.then(() => true));
    };
    const click = id => page.locator(`[data-action="${id}"]`).first().click();
    for (const [id,screen] of Object.entries(screens)) {
      await open(id);
      const expected = id === 'work' ? [...layouts,...workControls] : screen.actions;
      for (const [action] of expected) assert(await page.locator(`[data-action="${action}"]`).count(), `${id}: ${action}`);
      for (const [field,,required] of screen.fields ?? []) {
        assert.equal(await page.locator(`[name="${field}"]`).evaluate(el => el.required),required==='必須',`${id}: ${field}`);
      }
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${id} overflows`);
      if (!['search','detail','edit','change'].includes(id)) await page.screenshot({path:png(id),fullPage:true,animations:'disabled'});
    }
    await open('work');
    const startUrl = page.url();
    const chosen = page.locator('[data-action="W05"][data-row="2"]');
    await chosen.click();
    for (const [action, label,,,mode] of layouts) {
      await click(action);
      assert.equal(page.url(), startUrl, label);
      assert.equal(await page.locator(`[data-action="${action}"]`).getAttribute('aria-pressed'),'true');
      assert.equal(await page.getByRole('heading',{name:'工程一覧',exact:true}).count(),Number(mode!=='gantt'));
      assert.equal(await page.getByRole('heading',{name:'ガントチャート',exact:true}).count(),Number(mode!=='list'));
      if (mode!=='list') assert.equal(await page.locator('.bar.selected').getAttribute('data-row'),'2');
      if (mode==='stack' || mode==='side') {
        const [list,gantt] = await page.locator('.panes > section').evaluateAll(nodes => nodes.map(el => el.getBoundingClientRect().toJSON()));
        assert(mode==='stack' ? gantt.top>=list.bottom : gantt.left>=list.right, label);
      }
      if (mode!=='side') {
        await page.locator(`[data-action="${action}"]`).blur();
        await page.screenshot({path:png(`work-${mode}`),fullPage:true,animations:'disabled'});
      }
    }
    await open('projects');
    assert.equal(await page.locator('#profile').textContent(),'SA');
    await click('P03');
    await page.getByLabel('責任者',{exact:true}).uncheck();
    assert.equal(await page.getByRole('columnheader',{name:'責任者'}).count(),0);
    await page.locator('[data-project="0"]').check();
    await page.locator('[data-project="1"]').check();
    await click('P04');
    await page.getByText('案件横断・閲覧専用',{exact:false}).waitFor();
    assert.equal(await page.locator('.timeline .group').count(),2);
    assert.equal(await page.locator('[data-action="W17"]').count(),0);
    const shoot = name => page.screenshot({path:png(name),fullPage:true,animations:'disabled'});
    await shoot('work-cross');
    await click('N01');
    await click('P02');
    await page.waitForURL('**#screen=summary');
    await click('S07');
    await page.getByLabel('負荷超過',{exact:true}).check();
    await page.getByText('負荷超過 · 設計グループ',{exact:false}).waitFor();
    await click('S01');
    await page.waitForURL('**#screen=work');
    await click('N00');
    assert.equal(await page.locator('#primary-nav').count(),0);
    await click('N00');
    const holiday = page.locator('.axis .holiday').first();
    const oldWidth = (await holiday.boundingBox()).width;
    await click('W16');
    assert((await holiday.boundingBox()).width < oldWidth);
    await click('W04');
    await page.locator('#overlay.drawer[open]').waitFor();
    await shoot('search');
    await page.locator('#overlay [name="I03"]').fill('詳細設計');
    await click('F01');
    assert.equal(await page.locator('.track').count(),1);
    await click('W04');
    await page.locator('#overlay [name="I03"]').fill('');
    await click('F01');
    await click('W06');
    await page.getByRole('dialog',{name:'工程詳細'}).waitFor();
    await shoot('detail');
    await click('D01');
    assert.equal(await page.locator('#overlay [name="I01"]').inputValue(),'詳細設計');
    await click('E02');
    await page.getByRole('dialog',{name:'工程詳細'}).waitFor();
    await click('D05');
    await click('W01');
    await page.getByRole('dialog',{name:'工程の登録・編集'}).waitFor();
    await shoot('edit');
    await click('E01');
    assert.equal(new URL(page.url()).hash,'#screen=work');
    assert.equal(await page.locator('#overlay [name="I01"]').evaluate(el => el.validity.valueMissing),true);
    await page.locator('#overlay [name="I01"]').fill('制御設計');
    await page.locator('#overlay [name="I02"]').selectOption('設計');
    await click('E01');
    assert.equal(await page.locator('#overlay[open]').count(),0);
    await click('W17');
    await page.getByRole('textbox',{name:'工程名',exact:true}).fill('基本設計・確認');
    await page.locator('[data-inline]').getByRole('button',{name:'保存',exact:true}).click();
    assert.equal(await page.locator('.bar[data-row="0"]').textContent(),'W11基本設計・確認');
    await click('W15');
    await page.locator('#bar-color').selectOption({label:'緑'});
    assert.equal(await page.locator('.bar[data-row="1"]').evaluate(el=>el.style.background),'rgb(189, 235, 217)');
    await click('W15');
    await click('W19');
    await shoot('work-assigned');
    const bar = await page.locator('.bar[data-row="1"]').boundingBox();
    await page.mouse.move(bar.x+30,bar.y+bar.height/2);
    await page.mouse.down();
    await page.mouse.move(bar.x+92,bar.y+bar.height/2,{steps:6});
    await page.mouse.up();
    await page.getByRole('dialog',{name:'変更プレビュー・申請'}).waitFor();
    assert.notEqual(await page.locator('#overlay [name="I02"]').inputValue(),'2026-11-25');
    await shoot('change');
    await page.locator('#overlay #mock-conflict').check();
    await click('C02');
    await page.getByText('版が競合しました。再プレビューしてください。').waitFor();
    await click('C01');
    await click('C02');
    assert.equal(await page.locator('#overlay[open]').count(),0);
    await page.getByText('申請受付済み · 承認待ち（確定計画は未変更）').waitFor();
    assert.equal(new URL(page.url()).hash,'#screen=work');
    assert.deepEqual(errors,[]);
    renderGuide();
    console.log(`Captured ${Object.keys(screens).length+5} screenshots; verified layout, column settings, cross-project Gantt, search, editing, and submission.`);
  } finally {
    await browser.close();
  }
}
main().catch(error => {console.error(error);process.exitCode=1;});
