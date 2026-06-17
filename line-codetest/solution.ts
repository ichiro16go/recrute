function main(lines: string[]) {
  const output: string[] = [];

  const rate = parseFloat(lines[0]);
  const n = parseInt(lines[1]);
  const sellerNames: string[] = [];
  for (let i = 0; i < n; i++) {
    sellerNames.push(lines[2 + i]);
  }
  const m = parseInt(lines[2 + n]);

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

  const items = new Map<number, Item>();
  const itemNameToId = new Map<string, number>();
  let nextItemId = 1;

  const sales = new Map<number, Sale>();
  let nextSaleId = 1;

  const completedSales: CompletedSale[] = [];

  function getDate(time: string): string {
    return time.split('-')[0];
  }

  const EPS = 1e-9;

  function calcMargin(totalPrice: number, totalCost: number): number {
    if (totalPrice === 0) return 0;
    return (totalPrice - totalCost) / totalPrice;
  }

  // 利益率が基準を下回っているかチェック（精度を考慮）
  function isTooCheap(totalPrice: number, totalCost: number, rate: number): boolean {
    if (totalPrice === 0) return rate > EPS;
    // (P - C) / P < R  =>  P - C < P * R
    return (totalPrice - totalCost) < (totalPrice * rate) - EPS;
  }

  // 日付が変わったら販売許可を失効させる
  function expireSalesByDate(currentDate: string) {
    for (const sale of sales.values()) {
      if (!sale.expired && !sale.completed && sale.date !== currentDate) {
        sale.expired = true;
      }
    }
  }

  // 該当商品に対して有効な（失効していない）販売許可があるかチェック
  function hasActiveSaleForItem(itemId: number): boolean {
    for (const sale of sales.values()) {
      if (sale.itemId === itemId && !sale.expired && !sale.completed) {
        return true;
      }
    }
    return false;
  }

  // 同じ販売員の有効な販売許可を失効させる
  function expireSellerActiveSale(sellerId: number) {
    for (const sale of sales.values()) {
      if (sale.sellerId === sellerId && !sale.expired && !sale.completed) {
        sale.expired = true;
      }
    }
  }

  for (let i = 0; i < m; i++) {
    const queryLine = lines[3 + n + i];
    const parts = queryLine.split(' ');
    const queryType = parts[0];
    const time = parts[1];
    const currentDate = getDate(time);

    // 各クエリ処理の前に、日付による失効を処理
    expireSalesByDate(currentDate);

    if (queryType === 'register-item:') {
      const itemName = parts[2];
      const cost = parseInt(parts[3]);
      const price = parseInt(parts[4]);

      // 同名の商品が既に存在するか（削除されていないもの）
      if (itemNameToId.has(itemName)) {
        output.push('register-item: duplicated item');
        continue;
      }

      // 定価での利益率チェック
      if (isTooCheap(price, cost, rate)) {
        output.push('register-item: too cheap price');
        continue;
      }

      const id = nextItemId++;
      items.set(id, { id, name: itemName, cost, price, deleted: false });
      itemNameToId.set(itemName, id);
      output.push(`register-item: ${id}`);

    } else if (queryType === 'request-sale:') {
      const sellerId = parseInt(parts[2]);
      const itemId = parseInt(parts[3]);
      const salePrice = parseInt(parts[4]);

      const item = items.get(itemId);
      if (!item || item.deleted) {
        output.push('request-sale: no such item');
        continue;
      }

      // 販売価格が定価より高い場合
      if (salePrice > item.price) {
        output.push('request-sale: too expensive price');
        continue;
      }

      // 販売価格が定価と同じ場合は無条件で許可
      if (salePrice === item.price) {
        expireSellerActiveSale(sellerId);
        const saleId = nextSaleId++;
        sales.set(saleId, {
          id: saleId,
          sellerId,
          itemId,
          salePrice,
          itemCost: item.cost,
          date: currentDate,
          expired: false,
          completed: false
        });
        output.push(`request-sale: ${saleId}`);
        continue;
      }

      // 販売価格が定価未満の場合、追加の条件チェック

      // 販売価格が原価未満の場合は不許可
      if (salePrice < item.cost) {
        output.push('request-sale: too cheap price');
        continue;
      }

      // 販売後の販売員利益率チェック
      let sellerTotalPrice = 0;
      let sellerTotalCost = 0;
      for (const sale of completedSales) {
        if (sale.sellerId === sellerId) {
          sellerTotalPrice += sale.salePrice;
          sellerTotalCost += sale.itemCost;
        }
      }
      sellerTotalPrice += salePrice;
      sellerTotalCost += item.cost;
      if (isTooCheap(sellerTotalPrice, sellerTotalCost, rate)) {
        output.push('request-sale: too cheap price');
        continue;
      }

      // 販売後の商品利益率チェック
      let itemTotalPrice = 0;
      let itemTotalCost = 0;
      for (const sale of completedSales) {
        if (sale.itemId === itemId) {
          itemTotalPrice += sale.salePrice;
          itemTotalCost += sale.itemCost;
        }
      }
      itemTotalPrice += salePrice;
      itemTotalCost += item.cost;
      if (isTooCheap(itemTotalPrice, itemTotalCost, rate)) {
        output.push('request-sale: too cheap price');
        continue;
      }

      // 全てを通過した場合にのみ、以前の販売許可を失効させ新しい許可を出す
      expireSellerActiveSale(sellerId);

      const saleId = nextSaleId++;
      sales.set(saleId, {
        id: saleId,
        sellerId,
        itemId,
        salePrice,
        itemCost: item.cost,
        date: currentDate,
        expired: false,
        completed: false
      });
      output.push(`request-sale: ${saleId}`);

    } else if (queryType === 'complete-sale:') {
      const sellerId = parseInt(parts[2]);
      const saleId = parseInt(parts[3]);

      const sale = sales.get(saleId);
      if (!sale) {
        output.push('complete-sale: no such sale');
        continue;
      }

      if (sale.sellerId !== sellerId) {
        output.push('complete-sale: unauthorized operation');
        continue;
      }

      if (sale.expired || sale.completed) {
        output.push('complete-sale: permission expired');
        continue;
      }

      sale.completed = true;
      completedSales.push({
        sellerId: sale.sellerId,
        itemId: sale.itemId,
        salePrice: sale.salePrice,
        itemCost: sale.itemCost,
        completedTime: time
      });
      output.push('complete-sale: ok');

    } else if (queryType === 'delete-item:') {
      const itemId = parseInt(parts[2]);

      const item = items.get(itemId);
      if (!item || item.deleted) {
        output.push('delete-item: no such item');
        continue;
      }

      // 有効な（失効していない）販売許可があるかチェック
      if (hasActiveSaleForItem(itemId)) {
        output.push('delete-item: sales in progress');
        continue;
      }

      item.deleted = true;
      itemNameToId.delete(item.name);
      output.push('delete-item: ok');

    } else if (queryType === 'update-item:') {
      const itemId = parseInt(parts[2]);
      const newCost = parseInt(parts[3]);
      const newPrice = parseInt(parts[4]);

      const item = items.get(itemId);
      if (!item || item.deleted) {
        output.push('update-item: no such item');
        continue;
      }

      // 有効な（失効していない）販売許可があるかチェック
      if (hasActiveSaleForItem(itemId)) {
        output.push('update-item: sales in progress');
        continue;
      }

      if (isTooCheap(newPrice, newCost, rate)) {
        output.push('update-item: too cheap price');
        continue;
      }

      item.cost = newCost;
      item.price = newPrice;
      output.push('update-item: ok');

    } else if (queryType === 'get-margin-sellers:') {
      const startTime = parts[2];
      const endTime = parts[3];

      if (startTime > endTime) {
        output.push('get-margin-sellers: invalid time period');
        continue;
      }

      const sellerMargins: { id: number; name: string; margin: number }[] = [];
      for (let sellerId = 1; sellerId <= n; sellerId++) {
        let totalPrice = 0;
        let totalCost = 0;
        for (const sale of completedSales) {
          if (sale.sellerId === sellerId && sale.completedTime >= startTime && sale.completedTime <= endTime) {
            totalPrice += sale.salePrice;
            totalCost += sale.itemCost;
          }
        }
        const margin = calcMargin(totalPrice, totalCost);
        sellerMargins.push({ id: sellerId, name: sellerNames[sellerId - 1], margin });
      }

      sellerMargins.sort((a, b) => {
        if (Math.abs(b.margin - a.margin) > EPS) return b.margin - a.margin;
        return a.id - b.id;
      });

      output.push('get-margin-sellers:');
      for (const s of sellerMargins) {
        output.push(`${s.id} ${s.name} ${s.margin.toFixed(3)}`);
      }

    } else if (queryType === 'get-margin-items:') {
      const startTime = parts[2];
      const endTime = parts[3];

      if (startTime > endTime) {
        output.push('get-margin-items: invalid time period');
        continue;
      }

      // 現時点で登録されており削除されていない商品
      const activeItems: Item[] = [];
      for (const item of items.values()) {
        if (!item.deleted) {
          activeItems.push(item);
        }
      }

      const itemMargins: { id: number; name: string; margin: number }[] = [];
      for (const item of activeItems) {
        let totalPrice = 0;
        let totalCost = 0;
        for (const sale of completedSales) {
          if (sale.itemId === item.id && sale.completedTime >= startTime && sale.completedTime <= endTime) {
            totalPrice += sale.salePrice;
            totalCost += sale.itemCost;
          }
        }
        const margin = calcMargin(totalPrice, totalCost);
        itemMargins.push({ id: item.id, name: item.name, margin });
      }

      itemMargins.sort((a, b) => {
        if (Math.abs(b.margin - a.margin) > EPS) return b.margin - a.margin;
        return a.id - b.id;
      });

      output.push(`get-margin-items: ${itemMargins.length}`);
      for (const it of itemMargins) {
        output.push(`${it.id} ${it.name} ${it.margin.toFixed(3)}`);
      }
    }
  }

  // 出力
  process.stdout.write(output.join('\n') + '\n');
}

function readFromStdin(): Promise<string[]> {
  return new Promise(resolve => {
    let data: string = "";
    process.stdin.resume();
    process.stdin.setEncoding("utf8");

    process.stdin.on("data", d => {
      data += d;
    });
    process.stdin.on("end", () => {
      // \rを削除して各行に分割
      const lines = data.replace(/\r/g, '').split("\n");
      resolve(lines);
    });
  })
}

readFromStdin().then(main)
