/**
 * LINEヤフー コーディングテスト 解答
 * 
 * 【設計思想】
 * 1. 保守性: StoreManagerクラスに状態とビジネスロジックをカプセル化し、各クエリをメソッドとして独立。
 * 2. 精度: 浮動小数点数の丸め誤差を排除するため、利益率比較は整数の乗算ベースで実施。
 * 3. 可読性: 型定義の徹底と、JSDocによる各処理の意図の明文化。
 * 4. 堅牢性: 副作用の局所化（バリデーション通過後にのみ状態を更新）を徹底。
 */

interface Item {
  id: number;
  name: string;
  cost: number;
  price: number;
  deleted: boolean;
}

interface Sale {
  id: number;
  sellerId: number;
  itemId: number;
  salePrice: number;
  itemCost: number;
  date: string;
  expired: boolean;
  completed: boolean;
}

interface CompletedSale {
  sellerId: number;
  itemId: number;
  salePrice: number;
  itemCost: number;
  completedTime: string;
}

class StoreManager {
  private readonly items = new Map<number, Item>();
  private readonly itemNameToId = new Map<string, number>();
  private readonly sales = new Map<number, Sale>();
  private readonly completedSales: CompletedSale[] = [];
  
  private nextItemId = 1;
  private nextSaleId = 1;

  private readonly EPS = 1e-9;

  constructor(
    private readonly minMarginRate: number,
    private readonly sellerNames: string[]
  ) {}

  /**
   * 商品を新規登録する
   */
  public registerItem(itemName: string, cost: number, price: number): string {
    if (this.itemNameToId.has(itemName)) {
      return 'register-item: duplicated item';
    }

    if (this.isMarginTooCheap(price, cost)) {
      return 'register-item: too cheap price';
    }

    const id = this.nextItemId++;
    this.items.set(id, { id, name: itemName, cost, price, deleted: false });
    this.itemNameToId.set(itemName, id);
    return `register-item: ${id}`;
  }

  /**
   * 販売許可を申請する
   */
  public requestSale(sellerId: number, itemId: number, salePrice: number, currentDate: string): string {
    const item = this.items.get(itemId);
    if (!item || item.deleted) {
      return 'request-sale: no such item';
    }

    if (salePrice > item.price) {
      return 'request-sale: too expensive price';
    }

    // 定価販売でない場合、追加の利益率チェックを実施
    if (salePrice !== item.price) {
      if (salePrice < item.cost) {
        return 'request-sale: too cheap price';
      }

      // 販売員および商品の累計利益率が基準を下回らないか検証
      if (this.isSellerMarginTooCheap(sellerId, salePrice, item.cost)) {
        return 'request-sale: too cheap price';
      }
      if (this.isItemMarginTooCheap(itemId, salePrice, item.cost)) {
        return 'request-sale: too cheap price';
      }
    }

    // 全てのバリデーションを通過後、古い許可を失効させ、新しい許可を発行
    this.expireSellerActiveSale(sellerId);
    const saleId = this.nextSaleId++;
    this.sales.set(saleId, {
      id: saleId,
      sellerId,
      itemId,
      salePrice,
      itemCost: item.cost,
      date: currentDate,
      expired: false,
      completed: false
    });
    return `request-sale: ${saleId}`;
  }

  /**
   * 販売を完了させる
   */
  public completeSale(sellerId: number, saleId: number, time: string): string {
    const sale = this.sales.get(saleId);
    if (!sale) return 'complete-sale: no such sale';
    if (sale.sellerId !== sellerId) return 'complete-sale: unauthorized operation';
    if (sale.expired || sale.completed) return 'complete-sale: permission expired';

    sale.completed = true;
    this.completedSales.push({
      sellerId: sale.sellerId,
      itemId: sale.itemId,
      salePrice: sale.salePrice,
      itemCost: sale.itemCost,
      completedTime: time
    });
    return 'complete-sale: ok';
  }

  /**
   * 商品を削除する
   */
  public deleteItem(itemId: number): string {
    const item = this.items.get(itemId);
    if (!item || item.deleted) return 'delete-item: no such item';
    if (this.hasActiveSaleForItem(itemId)) return 'delete-item: sales in progress';

    item.deleted = true;
    this.itemNameToId.delete(item.name);
    return 'delete-item: ok';
  }

  /**
   * 商品情報を更新する
   */
  public updateItem(itemId: number, newCost: number, newPrice: number): string {
    const item = this.items.get(itemId);
    if (!item || item.deleted) return 'update-item: no such item';
    if (this.hasActiveSaleForItem(itemId)) return 'update-item: sales in progress';
    if (this.isMarginTooCheap(newPrice, newCost)) return 'update-item: too cheap price';

    item.cost = newCost;
    item.price = newPrice;
    return 'update-item: ok';
  }

  /**
   * 指定期間内の販売員利益率ランキングを取得する
   */
  public getMarginSellers(startTime: string, endTime: string): string[] {
    if (startTime > endTime) return ['get-margin-sellers: invalid time period'];

    const res: string[] = ['get-margin-sellers:'];
    const margins = this.sellerNames.map((name, index) => {
      const sellerId = index + 1;
      let totalP = 0, totalC = 0;
      for (const s of this.completedSales) {
        if (s.sellerId === sellerId && s.completedTime >= startTime && s.completedTime <= endTime) {
          totalP += s.salePrice;
          totalC += s.itemCost;
        }
      }
      return { id: sellerId, name, margin: this.calcMargin(totalP, totalC) };
    });

    margins.sort((a, b) => {
      if (Math.abs(b.margin - a.margin) > this.EPS) return b.margin - a.margin;
      return a.id - b.id;
    });

    margins.forEach(m => res.push(`${m.id} ${m.name} ${m.margin.toFixed(3)}`));
    return res;
  }

  /**
   * 指定期間内の商品利益率ランキングを取得する
   */
  public getMarginItems(startTime: string, endTime: string): string[] {
    if (startTime > endTime) return ['get-margin-items: invalid time period'];

    const activeItems = Array.from(this.items.values()).filter(it => !it.deleted);
    const margins = activeItems.map(item => {
      let totalP = 0, totalC = 0;
      for (const s of this.completedSales) {
        if (s.itemId === item.id && s.completedTime >= startTime && s.completedTime <= endTime) {
          totalP += s.salePrice;
          totalC += s.itemCost;
        }
      }
      return { id: item.id, name: item.name, margin: this.calcMargin(totalP, totalC) };
    });

    margins.sort((a, b) => {
      if (Math.abs(b.margin - a.margin) > this.EPS) return b.margin - a.margin;
      return a.id - b.id;
    });

    const res: string[] = [`get-margin-items: ${margins.length}`];
    margins.forEach(m => res.push(`${m.id} ${m.name} ${m.margin.toFixed(3)}`));
    return res;
  }

  /**
   * 日付変更に伴い過去の販売許可を失効させる
   */
  public processDailyExpiration(currentDate: string): void {
    for (const sale of this.sales.values()) {
      if (!sale.expired && !sale.completed && sale.date !== currentDate) {
        sale.expired = true;
      }
    }
  }

  // --- プライベート・ヘルパーメソッド ---

  private isMarginTooCheap(price: number, cost: number): boolean {
    if (price === 0) return this.minMarginRate > this.EPS;
    // (P - C) / P < R  =>  P - C < P * R
    return (price - cost) < (price * this.minMarginRate) - this.EPS;
  }

  private isSellerMarginTooCheap(sellerId: number, nextPrice: number, nextCost: number): boolean {
    let totalP = nextPrice, totalC = nextCost;
    for (const s of this.completedSales) {
      if (s.sellerId === sellerId) {
        totalP += s.salePrice;
        totalC += s.itemCost;
      }
    }
    return this.isMarginTooCheap(totalP, totalC);
  }

  private isItemMarginTooCheap(itemId: number, nextPrice: number, nextCost: number): boolean {
    let totalP = nextPrice, totalC = nextCost;
    for (const s of this.completedSales) {
      if (s.itemId === itemId) {
        totalP += s.salePrice;
        totalC += s.itemCost;
      }
    }
    return this.isMarginTooCheap(totalP, totalC);
  }

  private hasActiveSaleForItem(itemId: number): boolean {
    for (const s of this.sales.values()) {
      if (s.itemId === itemId && !s.expired && !s.completed) return true;
    }
    return false;
  }

  private expireSellerActiveSale(sellerId: number): void {
    for (const s of this.sales.values()) {
      if (s.sellerId === sellerId && !s.expired && !s.completed) {
        s.expired = true;
      }
    }
  }

  private calcMargin(totalP: number, totalC: number): number {
    return totalP === 0 ? 0 : (totalP - totalC) / totalP;
  }
}

/**
 * メインエントリーポイント
 */
async function main() {
  const lines = (await readFromStdin()).map(l => l.trim()).filter(l => l !== "");
  if (lines.length < 3) return;

  const minMarginRate = parseFloat(lines[0]);
  const sellerCount = parseInt(lines[1]);
  const sellerNames = lines.slice(2, 2 + sellerCount);
  const queryCount = parseInt(lines[2 + sellerCount]);
  const queries = lines.slice(3 + sellerCount, 3 + sellerCount + queryCount);

  const store = new StoreManager(minMarginRate, sellerNames);
  const finalOutput: string[] = [];

  for (const queryLine of queries) {
    const parts = queryLine.split(' ');
    const type = parts[0];
    const time = parts[1];
    const currentDate = time.split('-')[0];

    store.processDailyExpiration(currentDate);

    switch (type) {
      case 'register-item:':
        finalOutput.push(store.registerItem(parts[2], parseInt(parts[3]), parseInt(parts[4])));
        break;
      case 'request-sale:':
        finalOutput.push(store.requestSale(parseInt(parts[2]), parseInt(parts[3]), parseInt(parts[4]), currentDate));
        break;
      case 'complete-sale:':
        finalOutput.push(store.completeSale(parseInt(parts[2]), parseInt(parts[3]), time));
        break;
      case 'delete-item:':
        finalOutput.push(store.deleteItem(parseInt(parts[2])));
        break;
      case 'update-item:':
        finalOutput.push(store.updateItem(parseInt(parts[2]), parseInt(parts[3]), parseInt(parts[4])));
        break;
      case 'get-margin-sellers:':
        store.getMarginSellers(parts[2], parts[3]).forEach(l => finalOutput.push(l));
        break;
      case 'get-margin-items:':
        store.getMarginItems(parts[2], parts[3]).forEach(l => finalOutput.push(l));
        break;
    }
  }

  process.stdout.write(finalOutput.join('\n') + '\n');
}

/**
 * 標準入力読み取り
 */
function readFromStdin(): Promise<string[]> {
  return new Promise(resolve => {
    let data = "";
    process.stdin.resume();
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", d => data += d);
    process.stdin.on("end", () => resolve(data.replace(/\r/g, '').split("\n")));
  });
}

main();
