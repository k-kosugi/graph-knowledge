# 手順

## Knowledge Graph の作成フロー

1. Blob にデータをアップロード
2. オントロジーの定義
3. REST API で Knowledge Source を作成
   - 作成時、オントロジーを指定
   - データソース、インデクサー、インデックス、スキルセットは Foundry IQ が自動生成
4. Foundry IQ がオントロジーに従いデータを取得 (繰り返し処理)

```mermaid
flowchart LR
    subgraph human["人のワークフロー"]
        direction TB
        H1["1. Blob にデータをアップロード"]
        H2["2. オントロジーの定義<br/>(patent-ontology.jsonld)"]
        H3["3. REST API で<br/>Knowledge Source を作成<br/>(作成時、オントロジーを指定)"]
        H4["4. 結果を確認/必要なら作り直し"]
        H1 --> H2 --> H3 --> H4
    end

    BLOB[("Blob Storage<br/>documents/")]

    subgraph iq["Foundry IQ (AI Search) が自動生成/自動実行"]
        direction TB
        DS["データソース"]
        IDX["インデクサー<br/>(繰り返し処理)"]
        subgraph skill["スキルセット"]
            direction TB
            S1["本文抽出<br/>(Content Understanding)"]
            S2["埋め込み作成<br/>(Embedding)"]
            S3["トリプル抽出<br/>(オントロジーに従い LLM が抽出)"]
        end
        PROJ["インデックス投影"]
        CI[("チャンク用インデックス<br/>(本文 + ベクトル)")]
        GI[("グラフ用インデックス<br/>(ノード + エッジ)")]
        DS --> IDX --> S1
        S1 --> S2
        S1 --> S3
        S2 --> PROJ
        S3 --> PROJ
        PROJ --> CI
        PROJ --> GI
    end

    H1 -. "PDF を置く" .-> BLOB
    BLOB -. "取り込み元" .-> DS
    H2 -. "Knowledge Source に埋め込む" .-> S3
    H3 == "PUT で作成すると<br/>自動生成/実行開始" ==> DS
    GI -. "GQL で参照" .-> H4
    CI -. "ベクトル検索で参照" .-> H4
```

## Topic Graph の作成フロー (プレビュー)

入力は Blob ではなく、チャンクのベクトルを持つ既存の Search インデックスです (このプロジェクトでは Knowledge Source が作る `patents-ks-index`)。オントロジーは不要で、元のインデックスは変更されません。

1. 前提確認 (`topic-graph-build doctor`)
2. 入力インデックスを調べ、ビルド計画を作成 (`inspect` / `plan`)。承認カードで内容/時間/費用を確認して承認
3. 承認した計画を実行 (`apply`)
4. 新しいトピックインデックスを検証 (`verify`)
5. ローカル公開 (`publish`: ブラウズ用)。Search / Knowledge Base でトピック検索を使う場合は別途承認して有効化 (`configure-retrieval`)

```mermaid
flowchart LR
    subgraph human["人のワークフロー"]
        direction TB
        T1["1. 前提確認<br/>(doctor)"]
        T2["2. 入力インデックスを調べて計画作成<br/>(inspect / plan)<br/>承認カードで確認/承認"]
        T3["3. 計画を実行<br/>(apply)"]
        T4["4. 検証<br/>(verify)"]
        T5["5. 公開/トピック検索の有効化<br/>(publish / configure-retrieval)"]
        T1 --> T2 --> T3 --> T4 --> T5
    end

    SRC[("入力インデックス<br/>patents-ks-index<br/>(チャンク + ベクトル)")]

    subgraph tg["Topic Graph ビルド (apply)"]
        direction TB
        R["チャンクのベクトルを読む"]
        C["ベクトルをまとめて<br/>トピックの階層を作る"]
        N["チャットモデルが<br/>各トピックに名前を付ける"]
        R --> C --> N
    end

    TI[("トピック用インデックス<br/>(新規/別インデックス)")]

    T2 -. "入力として指定" .-> SRC
    SRC -. "読み取りのみ (変更しない)" .-> R
    T3 == "実行" ==> R
    N --> TI
    TI -. "ブラウズ / トピック検索" .-> T5
```

### Topic Graph のイメージ

チャンクをベクトルの近さでまとめ、トピックの階層にします。葉のトピックは最大100チャンクで、名前はチャットモデルが付けます。以下のトピック名は説明用の仮のものです。

```mermaid
flowchart TB
    ROOT(["コーパス全体"])
    ROOT --> A(["電池材料"])
    ROOT --> B(["電極の製造"])
    ROOT --> C(["特許の権利範囲"])

    A --> A1(["バインダ"])
    A --> A2(["導電助剤"])
    B --> B1(["スラリー調製"])
    B --> B2(["塗工/乾燥"])
    C --> C1(["請求項の記載"])

    A1 --> k1["チャンク"]
    A1 --> k2["チャンク"]
    A2 --> k3["チャンク"]
    B1 --> k4["チャンク"]
    B2 --> k5["チャンク"]
    C1 --> k6["チャンク"]

    classDef topic fill:#e6f4ff,stroke:#3b82f6
    classDef leaf fill:#f3f4f6,stroke:#9ca3af
    class ROOT,A,B,C,A1,A2,B1,B2,C1 topic
    class k1,k2,k3,k4,k5,k6 leaf
```

エンティティグラフとの違い: ノードは"個別のもの"ではなく"テーマ"で、辺は"意味のある関係"ではなく"親子 (包含)"です。

## デプロイ (azd up)

前提: `azd` / `python3` / `az`(azd の認証に利用) と、Azure へのログイン (`azd auth login`)。

```sh
azd up
```

環境名/サブスクリプション/リージョン (`gpt-5.6-luna` が使えるリージョン、例: `swedencentral`) を聞かれます。以下が一括で実行されます。

1. `azd provision` — Bicep (`infra/`) で Storage / AI Search / Foundry / ACR / Container Apps を作成
2. `postprovision` フック (`azure.yaml`) — `infra/data/*.pdf` のアップロード、Knowledge Source (取り込み開始/課金あり) と Knowledge Base の作成。既に存在するものはスキップ
3. `azd deploy` — `Dockerfile` を ACR でリモートビルドして Container Apps に反映

完了後に表示される `containerAppUrl` が UI の URL です。ロール付与の反映待ちで postprovision に数分かかることがあります。

破棄: `azd down --purge`
