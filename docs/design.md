# 設計 — xangi-tasks

## UIの文字と密度の基準（推奨）

右ペインを使うPC幅（901px以上）では、タイトルのラベル12px、タイトル・目標日・締め切りの入力文字14pxで編集本文と密度をそろえます。欄の高さ・日付入力の動作と、スマホ・タブレットの既存サイズは維持します。

編集ペインの本文とメモはPC14px・スマホ16pxです。スマホの入力欄16pxとタッチ領域44pxを維持します。

本体のファイラーを基準に、画面を切り替えても一覧・操作の密度が変わりにくい既定値を使います。拡張名・アイコンは本体の拡張開発ガイドに合わせ、既存IDを自動改名しません。これは新規UI・保守時の推奨で、利用者指定と用途に合う表示を優先します。例外申請や必須SDKは不要です。

- 一覧の主文字・ボタン・ナビ・通常ラベル: 13px（`--xangi-font-ui`）。
- 日時・説明などの補足: 12px（`--xangi-font-caption`）。短い件数やバッジ: 11px（`--xangi-font-micro`）。主要情報を小さい文字へ押し込みません。
- 画面名: 18px（`--xangi-font-heading`）。節見出し: 16px（`--xangi-font-section`）。一覧を巨大な見出しで占有しません。
- 記事・メール・Markdown・会話など読む本文: 16px、行高1.6〜1.75（`--xangi-font-reading`）。長文の見出しは24/18/16pxを目安にします。
- コード・ファイル編集: 13px、等幅（`--xangi-font-code`）。グラフ等の主要数値は24px（`--xangi-font-metric`）。

管理UIは端末のシステム書体を優先し、日本語などの代替書体はブラウザが選びます。本文と長文の入力欄には元の書体指定を使います。ブラウザの文字拡大を妨げず、親iframeから全子要素へフォントを強制注入しません。各拡張が同名のCSS変数を持ち、単体でも同じ基準を使います。取り込んだレポートHTMLや外部プレビューの本文は書き換えません。

余白は4px単位、薄い境界・中立色と青の操作色、角丸6〜8pxを既存画面に合わせて使います。情報の配置・機能・読み順は維持します。スマホでは入力欄16px、操作領域44px程度を確保し、文字だけでタップ領域を決めません。画面名はPC/スマホとも18pxを基本にし、長文本文を画面幅だけで縮小しません。

PC/スマホ・明暗テーマで、実際のcomputed style、長いラベル、スクロール、フォーカス、入力と戻る操作を確認します。本体の中と単体の両方を確認し、未確認の実機条件を報告します。

## 責務とデータの流れ

xangi-tasksはタスク・分類・設定を保存し、xangiへ作業を依頼します。AIの応答終了とタスクの完了は別です。応答終了後もタスクはOpenに残り、本人の操作でClosedになります。

```text
ブラウザ / 同梱スキル
  → xangi-tasks API → JSON保存
  → xangi /api/sessions → /api/chat または各platformのcontinue API
```

拡張IDとcapabilityは `xangi-tasks` / `xangi-tasks.manage` です。xangiが拡張プロセスとして本体を起動し、タスクAPI・JSON保存・同期処理をそのプロセス内で実行します。内部ポートは自動割当、画面とAPIの入口はxangiのポートです。メール取得には `xangi-mail` / `xangi-mail.read` を使います。

## 本文とメモの編集

本文とメモは、それぞれ独立したTiptapインスタンスで編集します。保存時はMarkdown文字列を既存の`description`・`notes`へ渡し、APIや保存形式は変更しません。読み込みだけでは保存せず、保存失敗・ポーリング・IME変換中に編集中の内容を置換しないよう管理します。HTMLタグやコメントを含む原文は、欠落を防ぐためtextareaで編集します。

`scripts/build-editor.js`がlockfileの依存からローカル配信用bundleと第三者ライセンス一覧を生成します。同じbundleを本文とメモで共有し、単体画面ではmoduleとして読み込み、拡張画面では既存のHTML生成処理で埋め込みます。

## タスク状態と実行状態

API・保存データ・画面で同じ名前を使います。画面のAllは一覧の表示条件であり、保存する状態ではありません。

- `status: inbox`（Inbox）: 採用前の候補。実行しません。
- `status: open`（Open）: 採用済みで未完了。手入力はここから始まります。
- `status: closed`（Closed）: 完了または却下。`closedReason`で区別します。

`executionStatus`は別の項目です。InboxとClosedでは`idle`、Openでは次の値を使います。

- `idle`: 未着手。
- `working`: 本人が手動で着手。
- `delegating`: xangiへ依頼を送る準備中。
- `running`: xangiが実行中。
- `review`: AIの処理終了または送信結果が不確かなため確認待ち。
- `completing`: 会話終了の確認を伴う完了処理中。
- `failed`: 接続・送信・実行の失敗。確認して再依頼できます。

`closedReason`はClosedなら`completed`または`dismissed`、それ以外は`null`です。却下もClosedとAllに表示し、削除とは区別します。削除は`deletedAt`による非表示で、タスクの状態やxangi会話を変更しません。

```text
Inbox --open--> Open --close--> Closed (completed)
Inbox --close---------------> Closed (completed)
Inbox --dismiss-------------> Closed (dismissed)
Closed --open--> Open

Openの実行状態:
idle --execution/start--> working
idle / working / review / failed --delegate--> delegating → running → review / failed
working / review / failed --execution/reset--> idle
```

状態の定義・検証は`public/task-state.js`をサーバーと画面で共有します。`taskPhase`は操作可否を判定するための関数で、保存フィールドではありません。不正な状態の組合せは起動・Import時に拒否し、黙ってレコードを捨てません。

## API

- `GET /api/health`: xangi-tasksとxangiの接続状態。
- `GET /api/tasks`: 削除済み以外の全タスク。各タスクは`status`・`executionStatus`・`closedReason`を返します。
- `POST /api/tasks`: Open / idleで新規作成。
- `GET /api/inbox`: Inboxだけの一覧。
- `POST /api/inbox`: 根拠付き候補をInboxへ登録。
- `GET /api/inbox/capabilities`: `sourceKeys: true`と`statusModel: 2`を返します。
- `GET /api/tasks/:id?history=0`: 会話履歴を取得せずタスクを取得。
- `PUT /api/tasks/:id`: タイトル・説明・メモ・目標日・実際の締切・繰り返し・カテゴリを編集。状態は専用APIで変更します。
- `POST /api/tasks/:id/open`: Inboxの採用、またはClosedの再オープン。Open / idleへ移します。
- `POST /api/tasks/:id/dismiss`: Inboxを却下。Closed / idle、理由はdismissed。
- `POST /api/tasks/:id/close`: 完了。Inboxからも直接Closed / idleへ移せます。理由はcompleted。
- `POST /api/tasks/:id/execution/start`: Openをworkingへ。
- `POST /api/tasks/:id/execution/reset`: Openをidleへ。タスクの再オープンとは別の操作です。
- `POST /api/tasks/:id/delegate`: エージェントまたはProjectへ依頼。
- `POST /api/tasks/:id/sync`: 実行状態を再取得。
- `DELETE /api/tasks/:id`: 非表示化。拡張中継ではPOSTの`/delete`も使用できます。

## 会話と実行の競合

Projectなしでは選択したエージェント、ProjectありではそのProjectの担当と会話先を使います。開いた会話は再利用し、クローズ済みなら新しい会話を作ります。依頼先変更には既存会話のクローズが必要です。

通常のProject/エージェント依頼では会話IDを保存してHTTP 202を返し、会話を新しいタブ（ブラウザ設定によってはウィンドウ）で開きます。送信操作時に空のタブを確保し、受付後に会話へ移動させます。依頼失敗や会話URLがない場合は確保したタブを閉じます。ポップアップの遮断やタブが閉じられた場合も依頼は続け、タスク詳細の会話リンクから開くよう案内します。202は依頼受付であり、AI処理や外部チャンネルへの投稿の完了ではありません。会話を使うタスクの完了操作はxangi側の会話を閉じません。

送信中はタスク単位のロックを保持し、早すぎる同期や二重依頼を防ぎます。遅れて届いた応答・エラーはClosedをOpenへ戻しません。再起動後は保存した実行状態を同期し、依頼本文を再送しません。

保存された会話方式が終了確認を必要とする場合は、`completing`と`completionOriginPhase`を保存します。会話が実行中なら202・`completionPending: true`を返し、同期で終了を再確認します。終了確認前はClosedにしません。この間は削除・再依頼・実行状態の手動変更を拒否します。

## 保存・繰り返し・Import

書込みはキューで直列化し、一時ファイルからatomic renameします。分類・設定はタスクJSONの`.collections.json`・`.settings.json`へ保存します。失敗時はメモリの変更も戻します。複数プロセスが同じデータを書く構成は対象外です。

繰り返しは`repeat={unit,interval,daysOfWeek}`、未指定はnullです。繰り返し日付計算はJST、週は月曜始まり、月末・閏年を補正します。完了と次回Open / idleの生成を一度の保存で行い、`nextTaskId`により再完了・再オープン・次回削除後の二重生成を防ぎます。

Export形式は`xangi-tasks-backup`、`version: 2`です。候補・却下・完了を含み、削除済みと認証キーは除きます。Importは内容と現在の保存データに結び付いた確認tokenを使い、確認後の変更や実行中タスクがあれば拒否します。取り込む実行中タスクはOpen / reviewにして、自動再実行しません。

置換前にバックアップを保存し、`.import.json`を確定点としてタスク・分類・設定を反映します。途中終了は次回起動で完了させます。

## UI

Inboxはカテゴリ一覧の独立項目、通常のタブはOpen / Closed / All。詳細では状態と進捗を小さく自動表示し、どちらも選択欄は置きません。手動の着手・リセットボタンも置きません。完了と再オープンは一覧のチェック、候補の採用は詳細の「採用してOpenへ」で行えます。カテゴリ・フォルダ開閉・タブ・並び順は同じブラウザで復元します。削除されたカテゴリは全カテゴリへ戻します。

デスクトップは分類・一覧・詳細、モバイルは詳細と分類を必要時に開きます。タイトルと説明は直接編集し、メタデータは変更時に保存します。画面はxangiの配色・テーマを使い、テーマはlight / dark / systemです。タスクや分類のドラッグ移動は同じ更新APIを使い、失敗時は保存内容を再取得します。

## 候補収集とNotion

同梱スキルがxangi-mailの重要メール、本人の会話、指定Googleカレンダーを読み、原文と既存タスクを照合してInboxへ登録します。`sourceKey`で採用・却下・削除後も同じ出典の重複を防ぎます。取得失敗・判断保留は再確認対象として残し、自動承認・実行はしません。

Notion親ページ設定は`PUT /api/settings/notion`、タスク別ページは`POST/PUT /api/tasks/:id/notion`、添付は`POST /api/tasks/:id/notion/files`です。認証情報はサーバーだけで扱い、結果が不確かな作成・添付を自動再送しません。全体バックアップはNotionではなくExport / Importを使います。

一覧の選択中タブ名はタブ内だけに表示し、上の見出しにはカテゴリを12pxで表示します。タブと更新ボタンは同じ行に置きます。設定ボタンと表示テーマの文字は16pxに統一します。一覧は14pxのタイトルと44px以上の操作領域を使い、編集欄は16px・高さ44pxへ統一します。

日付と、目標日を基準とする繰り返し設定を詳細フォームへ配置します。確認状態・根拠は折りたたみ、カテゴリは移動ハンドルから詳細設定を開いて変更します。本文は「タスクの内容」と呼び、メモとともに初期高さ180pxで編集します。

Inboxはカテゴリ一覧先頭の独立した受信箱です。カテゴリの絞り込みを適用せず全候補を表示し、通常のカテゴリのOpen/Closed/Allには候補を混ぜません。候補のcategoryIdは仮分類で、変更してもInboxのままです。「採用してOpenへ」で仮分類を保持してOpenへ移ります。

## Notion連携CLI

`skills/xs-xangi-tasks/scripts/tasks.py`は認証済みのxangi `extension_request`を使用します。`notion link`はGET→PUT `/api/tasks/:id/notion`（`page`）→GETで保存値を照合し、`notion show`はGETのみです。タスクIDは1つのpath segmentへエンコードします。更新の自動再送はせず、失敗を成功と報告しません。タスクメモやNotion本文は変更せず、API保存確認とUI確認は出力で区別します。

## 日付の契約

`targetDate`は自主的な目標日。`deadlineStatus`はunknown / none / confirmedで、confirmedだけがYYYY-MM-DD形式の`deadlineAt`を持ちます。根拠は`deadlineEvidence`。保存・Import時は同一のバリデーションを使います。`GET /api/tasks`は全件と`datePolicy`・ID別`dateSummaries`（今日の目標・目標日超過・7日以内の締切・締切超過）を返します。締切・目標日とも日本の暦日で判定します。締切は画面・API・保存・Export/Importですべて日付のみを扱います。日時形式は受け付けず、自動変換もしません。UIと委任は共有の`public/task-dates.js`を使用し、拡張HTMLにも埋め込みます。

`PUT /api/tasks/:id`は`sourceText`（4000文字）、`sourceUrl`（http/https、2000文字）、`sourceSpeaker`（120文字）で会話の根拠を編集します。省略は保持、空文字は消去。保存先は既存の`source.text/url/speaker`で、`source.key`は編集対象外です。締切の根拠は`deadlineEvidence`で独立に編集します。

## managed時の保存単位

既定データはsource外のworkspace・instance単位で保持します。保存先は明示指定またはinstance別の既定先で決めます。保存と更新条件は[使い方](usage.md#保存先と更新)を参照してください。
