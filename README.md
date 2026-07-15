# LINE AI法律相談bot(専用ページ方式)

公式LINEのリッチメニューから専用のAI相談ページを開き、事前に読み込ませた文献に基づいて質問に回答します。
友だちとのトーク画面には一切干渉しません(手動チャットはこれまで通り使えます)。

## 仕組み

リッチメニューのボタン(リンク) → AI相談ページ(このサイトの /chat.html) → 質問送信 → 文献抜粋を検索 → Claude(Haiku)が抜粋のみに基づき回答(出典ページ付き)。

- 対応分野: 破産・債務整理 / 交通事故 / 不貞慰謝料 / 離婚・婚姻費用 / 相続・遺産分割
- 文献は `docs/<分野>/` にMarkdown(`<<page N>>`区切り)で配置
- 迷惑利用対策として、1利用者あたり1日30問まで(`netlify/functions/ask.js` の DAILY_LIMIT で変更可)

## セットアップ

### 1. GitHubにアップロード

[GitHub Desktop](https://desktop.github.com/)(無料アプリ)の利用が簡単です。

1. GitHub Desktopをインストールし、GitHubアカウントでログイン
2. File → New repository → Name: `line-ai-bot` → Create
3. できたフォルダにこのZIPの中身をすべてコピー
4. GitHub Desktopで Commit → Publish repository(**Keep this code private にチェック**)

### 2. Netlifyでデプロイ

1. [app.netlify.com](https://app.netlify.com/) にGitHubアカウントでログイン
2. Add new site → Import an existing project → GitHub → `line-ai-bot` を選択 → Deploy
3. Site configuration → Environment variables に以下を登録して、Deploys → Trigger deploy で再デプロイ
   - `ANTHROPIC_API_KEY` : Anthropicコンソールで発行したAPIキー
4. `https://<サイト名>.netlify.app/chat.html` をスマホで開いて動作確認(まず破産分野でテスト)

※LINEのチャネルシークレット/アクセストークンはこの方式では使いません。

### 3. リッチメニュー

LINE Official Account Manager → リッチメニュー → 作成。各ボタンのアクションを**「リンク」**にして以下のURLを設定します。

| ボタン | URL |
|---|---|
| 破産・債務整理 | https://<サイト名>.netlify.app/chat.html?field=hasan |
| 交通事故 | https://<サイト名>.netlify.app/chat.html?field=kotsujiko |
| 不貞慰謝料 | https://<サイト名>.netlify.app/chat.html?field=futei |
| 離婚・婚姻費用 | https://<サイト名>.netlify.app/chat.html?field=rikon |
| 相続・遺産分割 | https://<サイト名>.netlify.app/chat.html?field=souzoku |
| (自由枠) | 電話・面談予約への導線など |

応答設定の変更(チャット/Webhook)は**不要**です。

## 文献の追加・更新

1. OCR済みテキスト(`<<page N>>`マーカー付き)を `docs/<分野>/書名.md` として保存
2. GitHub Desktopでコミット&プッシュ → Netlifyが自動再デプロイ(数分)

## 運用メモ

- 回答コスト目安: 1質問あたり3〜6円(Haiku)。Anthropicコンソールで利用上限の設定を推奨
- 回答の口調・ルールは `netlify/functions/ask.js` のシステムプロンプトと `docs/style/style.md` で調整
- ページの色・事務所名表示は `public/chat.html` 冒頭のCSS/HTMLで変更可能
