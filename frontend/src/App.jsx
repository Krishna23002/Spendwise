import { cloneElement, useEffect, useId, useState } from 'react';
import { dateLabel, monthLabel, percent, request, rupees, today } from './client.js';

const nav = [
  ['dashboard','Dashboard','▦'], ['new','Add transaction','＋'], ['history','History','≡'],
  ['categories','Categories','◇'], ['budgets','Budgets','◎'], ['reports','Monthly reports','▤'],
  ['charts','Spending charts','▥'], ['goals','Savings goals','☆'],
];
const stateText = {OK:'On track', NEAR:'Near limit', AT_LIMIT:'At limit', OVER:'Over budget'};
const emptyMonth = {income:'0', expenses:'0', balance:'0', transactions:0};
const initialEntry = () => ({type:'EXPENSE', categoryId:'', amount:'', date:today(), description:''});
const periodQuery = month => '?month=' + encodeURIComponent(month);
const onValue = set => event => set(event.target.value);
const titleCase = t => t === 'INCOME' ? 'Income' : 'Expense';

function Panel({children, title, kicker, description, className = ''}) {
  return <section className={'panel '+className}>
    {kicker && <p className="eyebrow">{kicker}</p>}
    <h2>{title}</h2>{description && <p className="muted panel-description">{description}</p>}
    {children}
  </section>;
}
function Field({label, children}) {
  const id = useId();
  return <div className="field"><label htmlFor={id}>{label}</label>{cloneElement(children,{id})}</div>;
}
function Amount({label='Amount (₹)', value, onChange, max='9999999999.99'}) {
  return <Field label={label}><input type="number" inputMode="decimal" min="0.01" step="0.01"
    max={max} value={value} onChange={onValue(onChange)} placeholder="0.00" required /></Field>;
}
function TypeSelect({value, onChange, disabled}) {
  return <Field label="Type"><select value={value} disabled={disabled} onChange={onValue(onChange)}>
    <option value="EXPENSE">Expense</option><option value="INCOME">Income</option>
  </select></Field>;
}
function CategorySelect({categories, value, onChange, type}) {
  const list = categories.filter(c => !type || c.type === type);
  return <Field label="Category"><select required value={value} onChange={onValue(onChange)}>
    <option value="">Choose a category</option>
    {list.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
  </select></Field>;
}
function Meter({value, kind=''}) {
  const n = Math.max(0, Math.min(100, value));
  return <div className={'meter '+kind} role="progressbar" aria-label="Progress" aria-valuenow={n}>
    <div style={{width:n+'%'}} /></div>;
}

function Auth({onLogin}) {
  const [mode,setMode] = useState('login');
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  async function submit(event) {
    event.preventDefault(); setError(''); setBusy(true);
    const {name,email,password} = Object.fromEntries(new FormData(event.currentTarget));
    let registered = false;
    try {
      if (mode === 'register') {
        await request('/auth/register',{method:'POST',data:{name,email,password}});
        registered = true;
      }
      await request('/auth/login',{method:'POST',data:{email,password},form:true});
      onLogin(await request('/auth/me'));
    } catch (err) {
      if (registered) setMode('login');
      setError(registered ? 'Account created. '+err.message : err.message);
    } finally { setBusy(false); }
  }
  return <main className="auth-shell">
    <div className="auth-story"><Brand /><p className="eyebrow">PERSONAL FINANCE, MADE CLEAR</p>
      <h1>See where your<br/><em>money goes.</em></h1>
      <p>Track income, keep spending in view, and set money aside for what matters to you.</p>
    </div>
    <Panel className="auth-panel" kicker="YOUR PRIVATE WORKSPACE" title={mode==='login'?'Welcome back':'Create your account'}>
      <form className="stack" onSubmit={submit}>
        {mode==='register' && <Field label="Name"><input name="name" autoComplete="name" maxLength={100} required /></Field>}
        <Field label="Email"><input type="email" name="email" autoComplete="username" maxLength={255} required /></Field>
        <Field label="Password"><input type="password" name="password" minLength={mode==='register'?8:undefined}
          maxLength={72} autoComplete={mode==='login'?'current-password':'new-password'} required /></Field>
        {mode==='register' && <small className="muted">Use at least 8 characters.</small>}
        {error && <p className="error" role="alert">{error}</p>}
        <button className="primary" type="submit" disabled={busy}>{mode==='login'?'Log in':'Register'}</button>
      </form>
      <button type="button" className="link-button" disabled={busy} onClick={() => {setMode(mode==='login'?'register':'login');setError('');}}>
        {mode==='login'?'Create an account':'Already registered? Log in'}
      </button>
    </Panel>
  </main>;
}
function Brand() { return <div className="brand"><span className="mark" aria-hidden="true">₹</span>SpendWise</div>; }

function Overview({report}) {
  return <div className="stats" aria-label="Monthly totals">
    <div className="stat stat-dark"><span>Net cash flow</span><strong>{rupees(report.balance)}</strong></div>
    <div className="stat"><span>Income</span><strong>{rupees(report.income)}</strong></div>
    <div className="stat"><span>Expenses</span><strong>{rupees(report.expenses)}</strong></div>
  </div>;
}

function Chart({rows, total, name='Spending by category', chartNote='Share of total spending for the selected month.'}) {
  return <Panel title={name} kicker="CATEGORY BREAKDOWN" description={chartNote}>
    {rows.length === 0 ? <div className="empty">Nothing to chart for this month yet.</div> :
      <ul className="chart-list">{rows.map((row,i) => {
        const share=percent(row.amount,total);
        return <li key={row.categoryId}><div className="chart-label"><strong>{row.category}</strong>
          <span>{rupees(row.amount)} · {share.toFixed(1)}%</span></div>
          <div className={'chart-track tone-'+(i%4)} aria-hidden="true"><span style={{width:Math.min(share,100)+'%'}} /></div></li>;
      })}</ul>}
  </Panel>;
}

function Alerts({budgets, go}) {
  const alerts = budgets.filter(b => b.status !== 'OK');
  return <Panel kicker="MONTHLY LIMITS" title="Budget watch">
    {!alerts.length ? <div className="empty">{budgets.length?'Your budgets are on track.':'Set a category budget to get alerts here.'}</div> :
      <ul className="alerts">{alerts.map(b => <li key={b.id}>
        <span className={'pill '+b.status}>{stateText[b.status]}</span>
        <strong>{b.category}</strong>
        <span>{b.status==='OVER' ? rupees(b.remaining.slice(1))+' over your limit' :
          rupees(b.spent)+' of '+rupees(b.monthlyLimit)}</span></li>)}</ul>}
    <button className="link-button" onClick={() => go('budgets')}>Manage budgets →</button>
  </Panel>;
}

function EntryForm({categories, editing, save, cancel, busy}) {
  const [form,setForm] = useState(() => editing ? {...editing,categoryId:String(editing.categoryId)} : initialEntry());
  const field = (key,value) => setForm(previous => ({...previous,[key]:value}));
  return <Panel title={editing?'Edit transaction':'Add a transaction'} kicker="RECORD" className="focused">
    <form className="stack" onSubmit={event => {event.preventDefault(); const {type,categoryId,amount,date,description}=form;
      save(editing?.id,{type,categoryId:Number(categoryId),amount,date,description});}}>
      <div className="form-pair"><TypeSelect value={form.type} onChange={value => setForm({...form,type:value,categoryId:''})} />
        <CategorySelect categories={categories} type={form.type} value={form.categoryId} onChange={value=>field('categoryId',value)} /></div>
      <div className="form-pair"><Amount value={form.amount} onChange={value=>field('amount',value)} />
        <Field label="Date"><input type="date" min="1900-01-01" max="9999-12-31" required value={form.date} onChange={e=>field('date',e.target.value)} /></Field></div>
      <Field label="Description (optional)"><textarea rows={3} maxLength={250} placeholder="e.g. Train pass or freelance payment"
        value={form.description} onChange={e=>field('description',e.target.value)} /></Field>
      <div className="buttons"><button className="primary" disabled={busy}>{editing?'Save changes':'Save transaction'}</button>
        <button type="button" className="secondary" disabled={busy} onClick={cancel}>Cancel</button></div>
    </form>
  </Panel>;
}

function History({rows, edit, remove, busy, go, preview = false}) {
  const [kind,setKind] = useState('');
  const displayed = preview ? rows.slice(0,5) : rows.filter(row=>!kind || row.type===kind);
  return <Panel title={preview?'Recent transactions':'Transaction history'} kicker="LEDGER">
    {!preview && <div className="history-tools"><Field label="Filter by type"><select value={kind} onChange={onValue(setKind)}>
      <option value="">All transactions</option><option value="INCOME">Income</option><option value="EXPENSE">Expenses</option>
    </select></Field></div>}
    {displayed.length===0?<div className="empty">No transactions match this view.</div> :
      <ul className="record-list">{displayed.map(row => <li key={row.id}>
        <div className="details"><strong>{row.description || row.category}</strong>
          <small>{row.category} · {dateLabel(row.date)} · {titleCase(row.type)}</small></div>
        <strong className={'amount '+row.type}>{row.type==='INCOME'?'+':'−'}{rupees(row.amount)}</strong>
        {!preview && <div className="buttons compact"><button type="button" className="secondary" aria-label={'Edit '+(row.description||row.category)}
          disabled={busy} onClick={()=>edit(row)}>Edit</button>
          <button type="button" className="danger" aria-label={'Delete '+(row.description||row.category)}
            disabled={busy} onClick={()=>remove(row)}>Delete</button></div>}
      </li>)}</ul>}
    {preview && <button className="link-button" onClick={()=>go('history')}>See transaction history →</button>}
  </Panel>;
}

function Categories({categories, mutate, busy}) {
  const [name,setName] = useState('');
  const [type,setType] = useState('EXPENSE');
  const [edit,setEdit] = useState(null);
  const reset = () => {setName('');setType('EXPENSE');setEdit(null);};
  return <div className="grid two">
    <Panel title={edit?'Rename category':'Create a category'} kicker="ORGANISE">
      <form className="stack" onSubmit={e=>{e.preventDefault();mutate(edit?'/categories/'+edit:'/categories',
        edit?'PUT':'POST',{name,type},edit?'Category renamed.':'Category created.',reset);}}>
        <Field label="Category name"><input required maxLength={60} value={name} onChange={onValue(setName)} /></Field>
        <TypeSelect value={type} onChange={setType} disabled={edit!==null} />
        <div className="buttons"><button className="primary" disabled={busy}>{edit?'Save category':'Add category'}</button>
          {edit && <button type="button" className="secondary" onClick={reset}>Cancel</button>}</div>
      </form>
    </Panel>
    <Panel title="Your categories" description="A category in use by a transaction or budget can be renamed but not deleted.">
      <ul className="record-list">{categories.map(c=><li key={c.id}><div className="details">
        <strong>{c.name}</strong><small>{titleCase(c.type)}</small></div>
        <div className="buttons compact"><button className="secondary" disabled={busy} onClick={()=>{setName(c.name);setType(c.type);setEdit(c.id);}}>Rename</button>
        <button className="danger" disabled={busy} onClick={()=>{
          if (window.confirm('Delete this category?')) mutate('/categories/'+c.id,'DELETE',null,'Category deleted.',reset);
        }}>Delete</button></div></li>)}</ul>
    </Panel>
  </div>;
}

function Budgets({categories, budgets, month, mutate, busy}) {
  const [categoryId,setCategory] = useState('');
  const [limit,setLimit] = useState('');
  return <div className="grid two"><Panel title="Set a monthly budget" kicker="PLAN" description={'Set or update an expense category limit for '+monthLabel(month)+'.'}>
    <form className="stack" onSubmit={e=>{e.preventDefault();mutate('/budgets','POST',
      {categoryId:Number(categoryId),monthlyLimit:limit,month},'Budget saved.',()=>{setCategory('');setLimit('');});}}>
      <CategorySelect categories={categories} type="EXPENSE" value={categoryId} onChange={setCategory} />
      <Amount label="Monthly limit (₹)" value={limit} onChange={setLimit} />
      <button className="primary" disabled={busy}>Save budget</button>
    </form>
  </Panel><Panel title="Category budgets" description="Alerts appear at 80% and when you reach or exceed a limit.">
    {budgets.length===0?<div className="empty">No budgets set for this month.</div>:<ul className="cards">
      {budgets.map(b=><li key={b.id}><div className="chart-label"><strong>{b.category}</strong><span className={'pill '+b.status}>{stateText[b.status]}</span></div>
        <div className="chart-label"><span>{rupees(b.spent)} spent</span><span>{rupees(b.monthlyLimit)} limit</span></div>
        <Meter value={percent(b.spent,b.monthlyLimit)} kind={b.status} />
        <div className="buttons compact"><button className="secondary" disabled={busy} onClick={()=>{setCategory(String(b.categoryId));setLimit(b.monthlyLimit);}}>Edit limit</button>
          <button className="danger" disabled={busy} onClick={()=>{if(window.confirm('Remove this monthly budget?')) mutate('/budgets/'+b.id,'DELETE',null,'Budget removed.');}}>Remove</button></div>
      </li>)}</ul>}
  </Panel></div>;
}

function GoalCard({goal,mutate,busy}) {
  const [amount,setAmount] = useState('');
  const progress = percent(goal.savedAmount,goal.targetAmount);
  return <li><div className="chart-label"><strong>{goal.name}</strong><span className="pill">{progress>=100?'Goal reached':progress.toFixed(0)+'%'}</span></div>
    <div className="chart-label"><span>{rupees(goal.savedAmount)} saved</span><span>{rupees(goal.targetAmount)} target</span></div>
    <Meter value={progress} />
    {progress<100 && <form className="contribute" onSubmit={e=>{e.preventDefault();mutate('/goals/'+goal.id+'/contributions','POST',
      {amount},'Contribution recorded.',()=>setAmount(''));}}>
      <Amount label="Contribution (₹)" value={amount} onChange={setAmount} />
      <button className="secondary" disabled={busy}>Record contribution</button>
    </form>}
    <button className="danger" disabled={busy} onClick={()=>{if(window.confirm('Remove this savings goal?')) mutate('/goals/'+goal.id,'DELETE',null,'Goal removed.');}}>Remove goal</button>
  </li>;
}

function Goals({goals, mutate, busy}) {
  const [name,setName] = useState('');
  const [amount,setAmount] = useState('');
  return <div className="grid two"><Panel title="Set a savings goal" kicker="SAVE" description="Log money you have set aside. This does not change your income or expense totals.">
    <form className="stack" onSubmit={e=>{e.preventDefault();mutate('/goals','POST',{name,targetAmount:amount},'Savings goal created.',()=>{setName('');setAmount('');});}}>
      <Field label="Goal name"><input required maxLength={100} value={name} onChange={onValue(setName)} placeholder="e.g. Emergency fund" /></Field>
      <Amount label="Target amount (₹)" value={amount} onChange={setAmount} />
      <button className="primary" disabled={busy}>Create goal</button>
    </form>
  </Panel><Panel title="Your progress">
    {goals.length===0?<div className="empty">No savings goals yet.</div>:
      <ul className="cards">{goals.map(goal=><GoalCard key={goal.id} goal={goal} mutate={mutate} busy={busy} />)}</ul>}
  </Panel></div>;
}

function Workspace({user,onLogout}) {
  const [screen,setScreen] = useState('dashboard');
  const [month,setMonth] = useState(today().slice(0,7));
  const [range,setRange] = useState('month');
  const [editing,setEditing] = useState(null);
  const [data,setData] = useState({month:'',report:emptyMonth,categories:[],history:[],breakdown:[],income:[],budgets:[],goals:[]});
  const [revision,setRevision] = useState(0);
  const [busy,setBusy] = useState(false);
  const [loading,setLoading] = useState(true);
  const [notice,setNotice] = useState('');
  const [error,setError] = useState('');
  const [loadError,setLoadError] = useState('');
  const refresh = () => setRevision(r=>r+1);

  useEffect(()=>{
    const controller = new AbortController(), signal = controller.signal;
    setLoading(true); setLoadError('');
    const query = periodQuery(month);
    Promise.all(['/categories','/transactions'+(range==='all'?'':query),'/reports/monthly'+query,
      '/reports/category-wise'+query,'/reports/category-wise'+query+'&type=INCOME','/budgets'+query,'/goals']
      .map(path=>request(path,{signal}))).then(([categories,history,report,breakdown,income,budgets,goals])=>{
      if(!signal.aborted) setData({month,categories,history,report,breakdown,income,budgets,goals});
    }).catch(err=>{if(!signal.aborted){if(err.status===401) onLogout(); else setLoadError(err.message);}})
      .finally(()=>{if(!signal.aborted)setLoading(false);});
    return ()=>controller.abort();
  },[month,range,revision,onLogout]);

  function go(page) {
    setScreen(page); setEditing(null); setNotice(''); setError('');
    window.scrollTo(0,0);
  }
  async function mutate(path,method,payload,message,after) {
    setBusy(true); setError(''); setNotice('');
    try {
      await request(path,{method,data:payload});
      after?.();
      refresh();
      setNotice(message);
    } catch(err) {
      if(err.status===401) onLogout();
      else setError(err.message);
    } finally {setBusy(false);}
  }
  async function logout() {
    setBusy(true);setError('');
    try {await request('/auth/logout',{method:'POST'});onLogout();}
    catch(err) {setError(err.message);} finally {setBusy(false);}
  }
  const dashboard = screen==='dashboard';
  const entry = screen==='new';
  const synced = data.month===month;
  const monthRows = data.history.filter(row => row.date.startsWith(month+'-'));
  const visible = synced || screen==='categories' || screen==='goals' || entry;
  const noDataYet = !data.month;

  return <div className="app-layout">
    <aside className="sidebar"><Brand/><p className="eyebrow">WORKSPACE</p><nav aria-label="Screens">
      {nav.map(([key,label,icon])=><button type="button" key={key} className={screen===key?'selected':''}
        aria-current={screen===key?'page':undefined} onClick={()=>go(key)}><span aria-hidden="true">{icon}</span>{label}</button>)}
    </nav><div className="sidebar-note">Private account · INR</div></aside>
    <main className="workspace">
      <div className="userline"><span className="account"><span aria-hidden="true" className="avatar">{user.name.trim().slice(0,1).toUpperCase()}</span>{user.name}</span>
        <button className="secondary" disabled={busy} onClick={logout}>Log out</button></div>
      <header className="workspace-header"><div><p className="eyebrow">PERSONAL FINANCE</p>
        <h1>{dashboard?'Finance dashboard':editing?'Edit transaction':nav.find(row=>row[0]===screen)[1]}</h1>
        <p className="muted">{dashboard?'Income, spending, and budget alerts at a glance.':
          screen==='history'?'Review, edit or remove your income and expenses.':'Track and plan your money in one place.'}</p></div>
        {!entry && screen!=='categories' && screen!=='goals' && <div className="period"><Field label="Report month">
          <input type="month" min="1900-01" max="9999-12" value={month} onChange={e=>{if(/^\d{4}-\d{2}$/.test(e.target.value))setMonth(e.target.value);}} /></Field></div>}
      </header>

      {(loading && !synced) && <p role="status" className="muted">Loading account data…</p>}
      <div className="feedback" aria-live="polite">
        {notice&&<p className="notice">{notice}</p>}{error&&<p className="error" role="alert">{error}</p>}
        {loadError&&<p className="error" role="alert">{loadError} <button className="link-button" onClick={refresh}>Retry</button></p>}
      </div>

      {!noDataYet && visible && <>
        {dashboard&&<><Overview report={data.report}/><div className="grid dashboard-grid">
          <Chart rows={data.breakdown} total={data.report.expenses}/><Alerts budgets={data.budgets} go={go}/>
        </div><History rows={monthRows} preview go={go}/></>}
        {entry&&<EntryForm key={editing?.id??'new'} categories={data.categories} editing={editing} busy={busy} cancel={()=>go('history')}
          save={(id,payload)=>mutate(id?'/transactions/'+id:'/transactions',id?'PUT':'POST',payload,id?'Transaction updated.':'Transaction saved.',
            ()=>{setMonth(payload.date.slice(0,7));go('history');})}/>}
        {screen==='history'&&<><div className="buttons history-top"><button className="primary" onClick={()=>go('new')}>+ Add transaction</button>
          <Field label="Date range"><select value={range} onChange={onValue(setRange)}><option value="month">Selected month</option><option value="all">All dates</option></select></Field></div>
          <History rows={range==='all'?data.history:monthRows} busy={busy}
            edit={row=>{go('new');setEditing(row);}} remove={row=>{if(window.confirm('Delete this transaction?')) mutate('/transactions/'+row.id,'DELETE',null,'Transaction deleted.');}}/></>}
        {screen==='categories'&&<Categories categories={data.categories} mutate={mutate} busy={busy}/>}
        {screen==='budgets'&&<Budgets key={month} categories={data.categories} budgets={data.budgets} month={month} mutate={mutate} busy={busy}/>}
        {screen==='reports'&&<><Overview report={data.report}/><div className="grid dashboard-grid">
          <Panel kicker={monthLabel(month)} title="Monthly summary"><p><strong>{data.report.transactions}</strong> transactions in this period.</p>
            <p className="muted">Net cash flow is total income minus total expenses.</p></Panel>
          <Chart rows={data.income} total={data.report.income} name="Income by category" chartNote="Share of total income for the selected month."/></div></>}
        {screen==='charts'&&<><Overview report={data.report}/><div className="grid dashboard-grid"><Chart rows={data.breakdown} total={data.report.expenses}/>
          <Chart rows={data.income} total={data.report.income} name="Income by category" chartNote="Share of total income for the selected month."/></div></>}
        {screen==='goals'&&<Goals goals={data.goals} mutate={mutate} busy={busy}/>}
      </>}
      <footer>SpendWise · Your records belong to your account.</footer>
    </main>
  </div>;
}

export default function App() {
  const [user,setUser] = useState(undefined);
  const [error,setError] = useState('');
  // State setter identity is stable; using it directly avoids re-running fetch effects.
  const [signout] = useState(()=>()=>setUser(null));
  function restore(signal) {
    setError('');
    request('/auth/me',{signal}).then(value=>{if(!signal?.aborted)setUser(value);})
      .catch(err=>{if(!signal?.aborted){if(err.status===401)setUser(null);else setError(err.message);}});
  }
  useEffect(()=>{
    const c=new AbortController();restore(c.signal);return()=>c.abort();
  },[]);
  if(user===undefined) return <main className="start"><Brand/>{error?
    <><p role="alert" className="error">{error}</p><button className="primary" onClick={()=>restore()}>Retry</button></>:
    <p role="status">Connecting to SpendWise…</p>}</main>;
  return user?<Workspace user={user} onLogout={signout}/>:<Auth onLogin={setUser}/>;
}
