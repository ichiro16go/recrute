// solution.ts
var StoreManager = class {
  constructor(minMarginRate, sellerNames) {
    this.minMarginRate = minMarginRate;
    this.sellerNames = sellerNames;
  }
  minMarginRate;
  sellerNames;
  items = /* @__PURE__ */ new Map();
  itemNameToId = /* @__PURE__ */ new Map();
  sales = /* @__PURE__ */ new Map();
  completedSales = [];
  nextItemId = 1;
  nextSaleId = 1;
  EPS = 1e-9;
  /**
   * 商品を新規登録する
   */
  registerItem(itemName, cost, price) {
    if (this.itemNameToId.has(itemName)) {
      return "register-item: duplicated item";
    }
    if (this.isMarginTooCheap(price, cost)) {
      return "register-item: too cheap price";
    }
    const id = this.nextItemId++;
    this.items.set(id, { id, name: itemName, cost, price, deleted: false });
    this.itemNameToId.set(itemName, id);
    return `register-item: ${id}`;
  }
  /**
   * 販売許可を申請する
   */
  requestSale(sellerId, itemId, salePrice, currentDate) {
    const item = this.items.get(itemId);
    if (!item || item.deleted) {
      return "request-sale: no such item";
    }
    if (salePrice > item.price) {
      return "request-sale: too expensive price";
    }
    if (salePrice !== item.price) {
      if (salePrice < item.cost) {
        return "request-sale: too cheap price";
      }
      if (this.isSellerMarginTooCheap(sellerId, salePrice, item.cost)) {
        return "request-sale: too cheap price";
      }
      if (this.isItemMarginTooCheap(itemId, salePrice, item.cost)) {
        return "request-sale: too cheap price";
      }
    }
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
  completeSale(sellerId, saleId, time) {
    const sale = this.sales.get(saleId);
    if (!sale) return "complete-sale: no such sale";
    if (sale.sellerId !== sellerId) return "complete-sale: unauthorized operation";
    if (sale.expired || sale.completed) return "complete-sale: permission expired";
    sale.completed = true;
    this.completedSales.push({
      sellerId: sale.sellerId,
      itemId: sale.itemId,
      salePrice: sale.salePrice,
      itemCost: sale.itemCost,
      completedTime: time
    });
    return "complete-sale: ok";
  }
  /**
   * 商品を削除する
   */
  deleteItem(itemId) {
    const item = this.items.get(itemId);
    if (!item || item.deleted) return "delete-item: no such item";
    if (this.hasActiveSaleForItem(itemId)) return "delete-item: sales in progress";
    item.deleted = true;
    this.itemNameToId.delete(item.name);
    return "delete-item: ok";
  }
  /**
   * 商品情報を更新する
   */
  updateItem(itemId, newCost, newPrice) {
    const item = this.items.get(itemId);
    if (!item || item.deleted) return "update-item: no such item";
    if (this.hasActiveSaleForItem(itemId)) return "update-item: sales in progress";
    if (this.isMarginTooCheap(newPrice, newCost)) return "update-item: too cheap price";
    item.cost = newCost;
    item.price = newPrice;
    return "update-item: ok";
  }
  /**
   * 指定期間内の販売員利益率ランキングを取得する
   */
  getMarginSellers(startTime, endTime) {
    if (startTime > endTime) return ["get-margin-sellers: invalid time period"];
    const res = ["get-margin-sellers:"];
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
    margins.forEach((m) => res.push(`${m.id} ${m.name} ${m.margin.toFixed(3)}`));
    return res;
  }
  /**
   * 指定期間内の商品利益率ランキングを取得する
   */
  getMarginItems(startTime, endTime) {
    if (startTime > endTime) return ["get-margin-items: invalid time period"];
    const activeItems = Array.from(this.items.values()).filter((it) => !it.deleted);
    const margins = activeItems.map((item) => {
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
    const res = [`get-margin-items: ${margins.length}`];
    margins.forEach((m) => res.push(`${m.id} ${m.name} ${m.margin.toFixed(3)}`));
    return res;
  }
  /**
   * 日付変更に伴い過去の販売許可を失効させる
   */
  processDailyExpiration(currentDate) {
    for (const sale of this.sales.values()) {
      if (!sale.expired && !sale.completed && sale.date !== currentDate) {
        sale.expired = true;
      }
    }
  }
  // --- プライベート・ヘルパーメソッド ---
  isMarginTooCheap(price, cost) {
    if (price === 0) return this.minMarginRate > this.EPS;
    return price - cost < price * this.minMarginRate - this.EPS;
  }
  isSellerMarginTooCheap(sellerId, nextPrice, nextCost) {
    let totalP = nextPrice, totalC = nextCost;
    for (const s of this.completedSales) {
      if (s.sellerId === sellerId) {
        totalP += s.salePrice;
        totalC += s.itemCost;
      }
    }
    return this.isMarginTooCheap(totalP, totalC);
  }
  isItemMarginTooCheap(itemId, nextPrice, nextCost) {
    let totalP = nextPrice, totalC = nextCost;
    for (const s of this.completedSales) {
      if (s.itemId === itemId) {
        totalP += s.salePrice;
        totalC += s.itemCost;
      }
    }
    return this.isMarginTooCheap(totalP, totalC);
  }
  hasActiveSaleForItem(itemId) {
    for (const s of this.sales.values()) {
      if (s.itemId === itemId && !s.expired && !s.completed) return true;
    }
    return false;
  }
  expireSellerActiveSale(sellerId) {
    for (const s of this.sales.values()) {
      if (s.sellerId === sellerId && !s.expired && !s.completed) {
        s.expired = true;
      }
    }
  }
  calcMargin(totalP, totalC) {
    return totalP === 0 ? 0 : (totalP - totalC) / totalP;
  }
};
async function main() {
  const lines = (await readFromStdin()).map((l) => l.trim()).filter((l) => l !== "");
  if (lines.length < 3) return;
  const minMarginRate = parseFloat(lines[0]);
  const sellerCount = parseInt(lines[1]);
  const sellerNames = lines.slice(2, 2 + sellerCount);
  const queryCount = parseInt(lines[2 + sellerCount]);
  const queries = lines.slice(3 + sellerCount, 3 + sellerCount + queryCount);
  const store = new StoreManager(minMarginRate, sellerNames);
  const finalOutput = [];
  for (const queryLine of queries) {
    const parts = queryLine.split(" ");
    const type = parts[0];
    const time = parts[1];
    const currentDate = time.split("-")[0];
    store.processDailyExpiration(currentDate);
    switch (type) {
      case "register-item:":
        finalOutput.push(store.registerItem(parts[2], parseInt(parts[3]), parseInt(parts[4])));
        break;
      case "request-sale:":
        finalOutput.push(store.requestSale(parseInt(parts[2]), parseInt(parts[3]), parseInt(parts[4]), currentDate));
        break;
      case "complete-sale:":
        finalOutput.push(store.completeSale(parseInt(parts[2]), parseInt(parts[3]), time));
        break;
      case "delete-item:":
        finalOutput.push(store.deleteItem(parseInt(parts[2])));
        break;
      case "update-item:":
        finalOutput.push(store.updateItem(parseInt(parts[2]), parseInt(parts[3]), parseInt(parts[4])));
        break;
      case "get-margin-sellers:":
        store.getMarginSellers(parts[2], parts[3]).forEach((l) => finalOutput.push(l));
        break;
      case "get-margin-items:":
        store.getMarginItems(parts[2], parts[3]).forEach((l) => finalOutput.push(l));
        break;
    }
  }
  process.stdout.write(finalOutput.join("\n") + "\n");
}
function readFromStdin() {
  return new Promise((resolve) => {
    let data = "";
    process.stdin.resume();
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", (d) => data += d);
    process.stdin.on("end", () => resolve(data.replace(/\r/g, "").split("\n")));
  });
}
main();
