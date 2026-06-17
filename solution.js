function main(lines) {
    var output = [];
    var rate = parseFloat(lines[0]);
    var n = parseInt(lines[1]);
    var sellerNames = [];
    for (var i = 0; i < n; i++) {
        sellerNames.push(lines[2 + i]);
    }
    var m = parseInt(lines[2 + n]);
    var items = new Map();
    var itemNameToId = new Map();
    var nextItemId = 1;
    var sales = new Map();
    var nextSaleId = 1;
    var completedSales = [];
    function getDate(time) {
        return time.split('-')[0];
    }
    function calcMargin(totalPrice, totalCost) {
        if (totalPrice === 0)
            return 0;
        return (totalPrice - totalCost) / totalPrice;
    }
    // 日付が変わったら販売許可を失効させる
    function expireSalesByDate(currentDate) {
        for (var _i = 0, _a = sales.values(); _i < _a.length; _i++) {
            var sale = _a[_i];
            if (!sale.expired && !sale.completed && sale.date !== currentDate) {
                sale.expired = true;
            }
        }
    }
    // 該当商品に対して有効な（失効していない）販売許可があるかチェック
    function hasActiveSaleForItem(itemId) {
        for (var _i = 0, _a = sales.values(); _i < _a.length; _i++) {
            var sale = _a[_i];
            if (sale.itemId === itemId && !sale.expired && !sale.completed) {
                return true;
            }
        }
        return false;
    }
    // 同じ販売員の有効な販売許可を失効させる
    function expireSellerActiveSale(sellerId) {
        for (var _i = 0, _a = sales.values(); _i < _a.length; _i++) {
            var sale = _a[_i];
            if (sale.sellerId === sellerId && !sale.expired && !sale.completed) {
                sale.expired = true;
            }
        }
    }
    for (var i = 0; i < m; i++) {
        var queryLine = lines[3 + n + i];
        var parts = queryLine.split(' ');
        var queryType = parts[0];
        var time = parts[1];
        var currentDate = getDate(time);
        // 各クエリ処理の前に、日付による失効を処理
        expireSalesByDate(currentDate);
        if (queryType === 'register-item:') {
            var itemName = parts[2];
            var cost = parseInt(parts[3]);
            var price = parseInt(parts[4]);
            // 同名の商品が既に存在するか（削除されていないもの）
            if (itemNameToId.has(itemName)) {
                output.push('register-item: duplicated item');
                continue;
            }
            // 定価での利益率チェック
            var itemMargin = (price - cost) / price;
            if (itemMargin < rate) {
                output.push('register-item: too cheap price');
                continue;
            }
            var id = nextItemId++;
            items.set(id, { id: id, name: itemName, cost: cost, price: price, deleted: false });
            itemNameToId.set(itemName, id);
            output.push("register-item: ".concat(id));
        }
        else if (queryType === 'request-sale:') {
            var sellerId = parseInt(parts[2]);
            var itemId = parseInt(parts[3]);
            var salePrice = parseInt(parts[4]);
            // 同じ販売員の以前の有効な販売許可を失効させる
            expireSellerActiveSale(sellerId);
            var item = items.get(itemId);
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
                var saleId_1 = nextSaleId++;
                sales.set(saleId_1, {
                    id: saleId_1,
                    sellerId: sellerId,
                    itemId: itemId,
                    salePrice: salePrice,
                    itemCost: item.cost,
                    date: currentDate,
                    expired: false,
                    completed: false
                });
                output.push("request-sale: ".concat(saleId_1));
                continue;
            }
            // 販売価格が定価未満の場合、追加の条件チェック
            // 販売価格が原価未満の場合は不許可
            if (salePrice < item.cost) {
                output.push('request-sale: too cheap price');
                continue;
            }
            // 販売後の販売員利益率チェック
            var sellerTotalPrice = 0;
            var sellerTotalCost = 0;
            for (var _i = 0, completedSales_1 = completedSales; _i < completedSales_1.length; _i++) {
                var sale = completedSales_1[_i];
                if (sale.sellerId === sellerId) {
                    sellerTotalPrice += sale.salePrice;
                    sellerTotalCost += sale.itemCost;
                }
            }
            sellerTotalPrice += salePrice;
            sellerTotalCost += item.cost;
            var newSellerMargin = calcMargin(sellerTotalPrice, sellerTotalCost);
            if (newSellerMargin < rate) {
                output.push('request-sale: too cheap price');
                continue;
            }
            // 販売後の商品利益率チェック
            var itemTotalPrice = 0;
            var itemTotalCost = 0;
            for (var _a = 0, completedSales_2 = completedSales; _a < completedSales_2.length; _a++) {
                var sale = completedSales_2[_a];
                if (sale.itemId === itemId) {
                    itemTotalPrice += sale.salePrice;
                    itemTotalCost += sale.itemCost;
                }
            }
            itemTotalPrice += salePrice;
            itemTotalCost += item.cost;
            var newItemMargin = calcMargin(itemTotalPrice, itemTotalCost);
            if (newItemMargin < rate) {
                output.push('request-sale: too cheap price');
                continue;
            }
            var saleId = nextSaleId++;
            sales.set(saleId, {
                id: saleId,
                sellerId: sellerId,
                itemId: itemId,
                salePrice: salePrice,
                itemCost: item.cost,
                date: currentDate,
                expired: false,
                completed: false
            });
            output.push("request-sale: ".concat(saleId));
        }
        else if (queryType === 'complete-sale:') {
            var sellerId = parseInt(parts[2]);
            var saleId = parseInt(parts[3]);
            var sale = sales.get(saleId);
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
        }
        else if (queryType === 'delete-item:') {
            var itemId = parseInt(parts[2]);
            var item = items.get(itemId);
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
        }
        else if (queryType === 'update-item:') {
            var itemId = parseInt(parts[2]);
            var newCost = parseInt(parts[3]);
            var newPrice = parseInt(parts[4]);
            var item = items.get(itemId);
            if (!item || item.deleted) {
                output.push('update-item: no such item');
                continue;
            }
            // 有効な（失効していない）販売許可があるかチェック
            if (hasActiveSaleForItem(itemId)) {
                output.push('update-item: sales in progress');
                continue;
            }
            var newMargin = (newPrice - newCost) / newPrice;
            if (newMargin < rate) {
                output.push('update-item: too cheap price');
                continue;
            }
            item.cost = newCost;
            item.price = newPrice;
            output.push('update-item: ok');
        }
        else if (queryType === 'get-margin-sellers:') {
            var startTime = parts[2];
            var endTime = parts[3];
            if (startTime > endTime) {
                output.push('get-margin-sellers: invalid time period');
                continue;
            }
            var sellerMargins = [];
            for (var sellerId = 1; sellerId <= n; sellerId++) {
                var totalPrice = 0;
                var totalCost = 0;
                for (var _b = 0, completedSales_3 = completedSales; _b < completedSales_3.length; _b++) {
                    var sale = completedSales_3[_b];
                    if (sale.sellerId === sellerId && sale.completedTime >= startTime && sale.completedTime <= endTime) {
                        totalPrice += sale.salePrice;
                        totalCost += sale.itemCost;
                    }
                }
                var margin = calcMargin(totalPrice, totalCost);
                sellerMargins.push({ id: sellerId, name: sellerNames[sellerId - 1], margin: margin });
            }
            sellerMargins.sort(function (a, b) {
                if (b.margin !== a.margin)
                    return b.margin - a.margin;
                return a.id - b.id;
            });
            output.push('get-margin-sellers:');
            for (var _c = 0, sellerMargins_1 = sellerMargins; _c < sellerMargins_1.length; _c++) {
                var s = sellerMargins_1[_c];
                output.push("".concat(s.id, " ").concat(s.name, " ").concat(s.margin.toFixed(3)));
            }
        }
        else if (queryType === 'get-margin-items:') {
            var startTime = parts[2];
            var endTime = parts[3];
            if (startTime > endTime) {
                output.push('get-margin-items: invalid time period');
                continue;
            }
            // 現時点で登録されており削除されていない商品
            var activeItems = [];
            for (var _d = 0, _e = items.values(); _d < _e.length; _d++) {
                var item = _e[_d];
                if (!item.deleted) {
                    activeItems.push(item);
                }
            }
            var itemMargins = [];
            for (var _f = 0, activeItems_1 = activeItems; _f < activeItems_1.length; _f++) {
                var item = activeItems_1[_f];
                var totalPrice = 0;
                var totalCost = 0;
                for (var _g = 0, completedSales_4 = completedSales; _g < completedSales_4.length; _g++) {
                    var sale = completedSales_4[_g];
                    if (sale.itemId === item.id && sale.completedTime >= startTime && sale.completedTime <= endTime) {
                        totalPrice += sale.salePrice;
                        totalCost += sale.itemCost;
                    }
                }
                var margin = calcMargin(totalPrice, totalCost);
                itemMargins.push({ id: item.id, name: item.name, margin: margin });
            }
            itemMargins.sort(function (a, b) {
                if (b.margin !== a.margin)
                    return b.margin - a.margin;
                return a.id - b.id;
            });
            output.push("get-margin-items: ".concat(itemMargins.length));
            for (var _h = 0, itemMargins_1 = itemMargins; _h < itemMargins_1.length; _h++) {
                var it = itemMargins_1[_h];
                output.push("".concat(it.id, " ").concat(it.name, " ").concat(it.margin.toFixed(3)));
            }
        }
    }
    // 出力
    console.log(output.join('\n'));
}
function readFromStdin() {
    return new Promise(function (resolve) {
        var data = "";
        process.stdin.resume();
        process.stdin.setEncoding("utf8");
        process.stdin.on("data", function (d) {
            data += d;
        });
        process.stdin.on("end", function () {
            // \rを削除して各行に分割
            var lines = data.replace(/\r/g, '').split("\n");
            resolve(lines);
        });
    });
}
readFromStdin().then(main);
