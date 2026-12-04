import { Link, Route, Routes } from 'react-router'
import { PwaUpdatePrompt } from './components/PwaUpdatePrompt'
import { cairoToday, formatDate } from './lib/dates'
import { formatMoney, toPiasters } from './lib/money'

function Header() {
  return (
    <header className="border-b border-navy-100 bg-white">
      <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3">
        <div className="leading-tight">
          <div className="text-lg font-bold text-navy">
            PRIME ACC <span className="text-brand-red">Accountant</span>
          </div>
          <div className="text-xs text-navy/70">سامح عبد الراضي وشركاه</div>
        </div>
        <nav className="flex gap-4 text-sm font-medium text-navy">
          <Link to="/">الموظف</Link>
          <Link to="/admin">الإدارة</Link>
        </nav>
      </div>
    </header>
  )
}

function EmployeeHome() {
  // Placeholder: balances come from the database view in Phase 3.
  const balance = toPiasters('-50.47')
  const owed = balance < 0
  return (
    <main className="mx-auto max-w-md space-y-4 p-4">
      <p className="text-sm text-navy/70">{formatDate(cairoToday())}</p>
      <section className="rounded-2xl bg-navy p-5 text-white shadow">
        <div className="text-sm text-navy-100">رصيد العهدة</div>
        <div className={`mt-1 text-3xl font-bold ${owed ? 'text-red-300' : ''}`}>{formatMoney(balance)}</div>
        {owed && <div className="mt-1 text-xs text-navy-100">المكتب مدين لك بهذا المبلغ</div>}
      </section>
      <div className="grid grid-cols-2 gap-3">
        <button className="rounded-xl bg-brand-red py-3 font-medium text-white">+ مصروف</button>
        <button className="rounded-xl border border-navy py-3 font-medium text-navy">+ مهمة</button>
      </div>
    </main>
  )
}

function AdminHome() {
  return (
    <main className="mx-auto max-w-5xl p-4">
      <h1 className="text-xl font-bold text-navy">لوحة الإدارة</h1>
      <p className="mt-2 text-navy/70">قيد الإنشاء</p>
    </main>
  )
}

export default function App() {
  return (
    <div className="min-h-dvh">
      <Header />
      <Routes>
        <Route path="/" element={<EmployeeHome />} />
        <Route path="/admin" element={<AdminHome />} />
      </Routes>
      <PwaUpdatePrompt />
    </div>
  )
}
