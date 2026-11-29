// LOCAL REVIEW ONLY. In-memory fixtures; never contacts the backend/production DB.
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url),
  { build } = require("../backend/node_modules/esbuild");
const permissions = [
  "dailyAccounts.view",
  "expenses.view",
  "expenses.create",
  "expenses.print",
  "revenues.view",
  "revenues.create",
  "revenues.print",
  "customers.view",
  "customers.edit",
  "customers.print",
];
const entry = `import React from 'react';import {createRoot} from 'react-dom/client';import FinancialWorkspaces from './src/components/FinancialWorkspaces';import {FinancePageModern} from './src/App';import CustomerLedgerPage from './src/components/CustomerLedgerPage';import './src/styles.css';
const session={role:'Master',username:'test',email:'test@isolated.invalid',fullName:'Local review',permissions:${JSON.stringify(permissions)}};
createRoot(document.getElementById('root')).render(<FinancialWorkspaces renderTransactions={(period,permissions)=><FinancePageModern session={{...session,permissions}} period={period} onOrderClick={id=>{window.lastOpenedOrder=id;}}/>} renderCustomer={(period,permissions)=><CustomerLedgerPage workspacePeriod={period} permissions={permissions} customers={[{id:'11111111-1111-4111-8111-111111111111',client_name:'عميل اختبار محلي',client_code:'C-1',source_person:'طرف محلي'}]} parties={['طرف محلي']} session={session} onOrderClick={id=>{window.lastOpenedOrder=id;}}/>} onOrderClick={id=>{window.lastOpenedOrder=id;}}/>);`;
const bundle = await build({
  stdin: { contents: entry, resolveDir: process.cwd(), loader: "tsx" },
  bundle: true,
  format: "esm",
  write: false,
  outdir: "review",
  define: { "import.meta.env": '{"VITE_USE_SERVER_AUTH":"true"}' },
  loader: { ".png": "dataurl" },
  logLevel: "error",
  plugins: [
    {
      name: "finance-export",
      setup(b) {
        b.onLoad({ filter: /[\\/]src[\\/]App\.tsx$/ }, () => ({
          contents:
            readFileSync("src/App.tsx", "utf8") +
            "\nexport {FinancePageModern};",
          loader: "tsx",
        }));
      },
    },
  ],
});
const js = bundle.outputFiles.find((f) => f.path.endsWith(".js")).text,
  css = bundle.outputFiles.find((f) => f.path.endsWith(".css")).text;
let unlocked = false,
  failSave = false;
let loseResponse=false;
const saveEvents=[];
const reviewSources=[{id:'88888888-8888-4888-8888-888888888888',name:'مصدر اختبار محلي'}];
const reviewSuppliers=[{id:'99999999-9999-4999-8999-999999999999',name:'مورد اختبار محلي'}];
const reviewPeriods=[];
const records = [
  {
    id: "local-1",
    transaction_type: "income",
    date: "2026-11-12",
    description: "إيراد اختبار محلي",
    amount: 125.5,
    account_destination: "مصدر محلي",
    expense_type: "اختبار",
    order_id: "local-order",
    detail_number: "00001",
  },
  {
    id: "local-2",
    transaction_type: "expense",
    date: "2026-11-13",
    description: "مصروف اختبار محلي",
    amount: 25.25,
    account_destination: "مصدر محلي",
    expense_type: "اختبار",
  },
];
createServer(async (req, res) => {
  const url = new URL(req.url, "http://127.0.0.1");
  const send = (data, status = 200) => {
    res.writeHead(status, { "Content-Type": "application/json" });
    res.end(JSON.stringify(data));
  };
  if (url.pathname === "/app.js") {
    res.writeHead(200, { "Content-Type": "application/javascript" });
    return res.end(js);
  }
  if (url.pathname === "/app.css") {
    res.writeHead(200, { "Content-Type": "text/css" });
    return res.end(css);
  }
  if (url.pathname === "/api/finance/maintenance")
    return send({
      enabled: true,
      unlocked,
      expiresAt: unlocked ? new Date(Date.now() + 900000).toISOString() : null,
      permissions,
    });
  if (url.pathname === "/api/finance/maintenance/unlock") {
    let body = "";
    for await (const chunk of req) body += chunk;
    if (JSON.parse(body).password !== "test-unlock")
      return send({ message: "كلمة المرور غير صحيحة" }, 403);
    unlocked = true;
    return send({ unlocked });
  }
  if (url.pathname === "/__test/expire") {
    unlocked = false;
    return send({ ok: true });
  }
  if (url.pathname === "/__test/fail") {
    failSave = !failSave;
    return send({ failSave });
  }
  if(url.pathname==='/__test/lose-response'){loseResponse=true;return send({ok:true});}
  if(url.pathname==='/__test/save-state')return send({records:records.length,events:saveEvents});
  if (url.pathname.startsWith("/api/") && !unlocked)
    return send({ message: "كلمة مرور الصيانة" }, 423);
  if (url.pathname === "/api/finance/years")
    return send({ years: [2026, 2025] });
  if(['/api/finance/suppliers','/api/finance/payment-sources'].includes(url.pathname)){
    const suppliers=url.pathname.endsWith('/suppliers');const list=suppliers?reviewSuppliers:reviewSources;
    if(req.method==='POST'){let body='';for await(const chunk of req)body+=chunk;const {name}=JSON.parse(body);const record={id:crypto.randomUUID(),name};list.push(record);return send({record},201);}
    return send(suppliers?{suppliers:list}:{sources:list});
  }
  if(url.pathname==='/api/finance/periods'){
    if(req.method==='POST'){let body='';for await(const chunk of req)body+=chunk;const {kind,anchor}=JSON.parse(body);const from_date=anchor.slice(0,7)+'-01';const date=new Date(from_date+'T00:00:00Z');date.setUTCMonth(date.getUTCMonth()+1);let record=reviewPeriods.find(p=>p.kind===kind&&p.from_date===from_date);if(!record){record={id:crypto.randomUUID(),kind,from_date,to_date:date.toISOString().slice(0,10),opening_balance:'0.00',closing_balance:null,closed_at:null};reviewPeriods.push(record);}return send({period:record},201);}
    return send({periods:reviewPeriods});
  }
  if (url.pathname.startsWith("/api/finance/suppliers/")) {
    const filtered=records.filter(r=>r.supplier_id===url.pathname.split("/")[4]&&r.date>=url.searchParams.get("from")&&r.date<url.searchParams.get("to"));
    const income=filtered.filter(r=>["income","إيراد"].includes(r.transaction_type)).reduce((sum,r)=>sum+Math.round(Number(r.amount)*100),0)/100;
    const expense=filtered.filter(r=>["expense","مصروف"].includes(r.transaction_type)).reduce((sum,r)=>sum+Math.round(Number(r.amount)*100),0)/100;
    return send({transactions:filtered,incomeTotal:income,expenseTotal:expense,netTotal:Math.round((income-expense)*100)/100,total:filtered.length});
  }
  if (url.pathname === "/api/finance/transactions") {
    if (req.method === "POST") {
      let body = "";
      for await (const chunk of req) body += chunk;
      if (failSave)
        return send({ error: "تعذر تأكيد حفظ المعاملة — اختبار محلي" }, 503);
      const data = JSON.parse(body);
      let row = records.find((r) => r.client_key === data.client_key);
      if(row&&Object.entries(data).some(([key,value])=>String(row[key]??'')!==String(value))){saveEvents.push({key:data.client_key,amount:data.amount,status:409});return send({error:'مرجع الحفظ مستخدم لحركة مختلفة — اختبار محلي'},409);}
      if (!row) {
        row = { ...data, id: crypto.randomUUID(),receipt_number:'LOCAL-'+String(records.length+1) };
        records.push(row);
        if(loseResponse){loseResponse=false;saveEvents.push({key:data.client_key,amount:data.amount,status:503});return send({error:'انقطع الرد بعد الحفظ — اختبار محلي'},503);}
      }
      saveEvents.push({key:data.client_key,amount:data.amount,status:201});
      return send({ transaction: row }, 201);
    }
    const rows = records.filter(
      (r) =>
        r.date >= url.searchParams.get("from") &&
        r.date < url.searchParams.get("to"),
    );
    const income = rows
        .filter((r) => ["income", "إيراد"].includes(r.transaction_type))
        .reduce((s, r) => s + Number(r.amount), 0),
      expense = rows
        .filter((r) => ["expense", "مصروف"].includes(r.transaction_type))
        .reduce((s, r) => s + Number(r.amount), 0);
    return send({
      transactions: rows,
      incomeTotal: income,
      expenseTotal: expense,
      netTotal: income - expense,
      total: rows.length,
      sources:[...new Set(rows.map(row=>row.account_destination).filter(Boolean))].map(name=>({name,net:String(rows.filter(row=>row.account_destination===name).reduce((sum,row)=>sum+(["income","إيراد"].includes(row.transaction_type)?1:-1)*Math.round(Number(row.amount)*100),0)/100)})),
    });
  }
  if (url.pathname.startsWith("/api/finance/customer-ledger/"))
    return send({
      customer: {
        id: url.pathname.split("/").at(-1),
        name: "عميل اختبار محلي",
        code: "C-1",
        party: "طرف محلي",
      },
      periods: [
        {
          id: "active-period",
          seq: 1,
          status: "active",
          opened_at: "2026-01-01",
          opening_balance: 0,
        },
      ],
      period: {
        id: "active-period",
        seq: 1,
        status: "active",
        openingBalance: 0,
        closingBalance: 100.25,
        opened_at: "2026-11-01",
        closed_at: null,
      },
      closing: null,
      summary: {
        operationCount: 2,
        totalWork: 125.5,
        totalPayments: 25.25,
        currentBalance: 100.25,
      },
      rows: [
        {
          id: "local-charge",
          kind: "charge",
          source: "order",
          txn_date_text: "2026-11-12",
          order_id: "local-order",
          order_number: "00001",
          description: "شغل محلي",
          debit: 125.5,
          credit: 0,
          balance: 125.5,
          quantity: 1,
          price: 125.5,
        },
        {id:"local-payment",kind:"payment",source:"ledger",txn_date_text:"2026-11-13",order_id:"local-order",order_number:"00001",description:"دفعة اختبار محلي",receipt_number:"TEST-1",payment_method:"مصدر محلي",debit:0,credit:25.25,balance:100.25,quantity:0,price:0},
      ],
      total: 2,
      hasMore: false,
    });
  if (url.pathname.startsWith("/api/"))
    return send({ message: "Not implemented in isolated review" }, 404);
  res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
  res.end(
    '<!doctype html><html dir="rtl" lang="ar"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/app.css"></head><body><div id="root"></div><script type="module" src="/app.js"></script></body></html>',
  );
}).listen(5199, "127.0.0.1", () =>
  console.log(
    "Isolated finance review: http://127.0.0.1:5199 ; fixture unlock: test-unlock ; no production access.",
  ),
);
