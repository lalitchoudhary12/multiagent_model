// import React from "react";
// import AvailabilityChecker from "./components/AvailabilityChecker";
// import MailSender from "./components/MailSender";
// import ReplyReader from "./components/ReplyReader";
// import Scheduler from "./components/Scheduler";
// import "./App.css";

// export default function App() {
//   return (
//     <div className="container">
//       <h1>Outlook Auto Meeting Scheduler</h1>

//       <AvailabilityChecker />
//       <MailSender />
//       <ReplyReader />
//       <Scheduler />
//     </div>
//   );
// }





import React, { useState, useEffect } from "react";
import AuthButton from "./components/AuthButton";
import AvailabilityChecker from "./components/AvailabilityChecker";
import MailSender from "./components/MailSender";
import ReplyReader from "./components/ReplyReader";
import Scheduler from "./components/Scheduler";
import AutoFlow from "./components/AutoFlow";
import DashboardProgress from "./components/DashboardProgress";
import { FiCalendar, FiUsers, FiMail, FiCheckCircle, FiZap } from "react-icons/fi";
import "./App.css";

export default function App() {
  const [userEmail, setUserEmail] = useState(() => localStorage.getItem("user_email") || "");
  const [prefillSlot, setPrefillSlot] = useState(null);
  const [progress, setProgress] = useState({ auth:false, inputs:false, availability:false, slotChosen:false, emailSent:false });
  const [activeSection, setActiveSection] = useState('auth');

  useEffect(() => {
    if (userEmail) {
      localStorage.setItem("user_email", userEmail);
    }
  }, [userEmail]);

  return (
    <div className="layout">
      <aside className="sidebar">
        <div className="brand">🗓️ Scheduler Pro</div>
        <nav className="nav">
          <a href="#auth" className={activeSection==='auth'? 'active':''} onClick={e=>{e.preventDefault(); setActiveSection('auth');}}>Auth</a>
          <a href="#availability" className={activeSection==='availability'? 'active':''} onClick={e=>{e.preventDefault(); setActiveSection('availability');}}>Availability</a>
          <a href="#mail" className={activeSection==='mail'? 'active':''} onClick={e=>{e.preventDefault(); setActiveSection('mail');}}>Mail</a>
          <a href="#replies" className={activeSection==='replies'? 'active':''} onClick={e=>{e.preventDefault(); setActiveSection('replies');}}>Replies</a>
          <a href="#schedule" className={activeSection==='schedule'? 'active':''} onClick={e=>{e.preventDefault(); setActiveSection('schedule');}}>Schedule</a>
        </nav>
        <div className="sidebar-foot">© 2025</div>
      </aside>
      <main className="main">
        <header className="dash-header">
          <h1 className="app-title">Personal Auto Meeting Scheduler</h1>
          <div className="header-right">
            <DashboardProgress progress={progress} />
          </div>
        </header>
        <section id="auth" className={`card section-auth ${activeSection==='auth'? 'show':'hide'}`}>
          <div style={{flex:1}}>
            <p className="muted"><FiZap /> Authenticate with Google to enable calendar & Gmail actions.</p>
            <AuthButton />
          </div>
          <div style={{flex:1}}>
            <label>Signed-in user email</label>
            <input
              placeholder="Paste the email that completed OAuth (e.g. you@gmail.com)"
              value={userEmail}
              onChange={(e) => setUserEmail(e.target.value)}
            />
            <small className="muted">After consenting in the Google tab, you'll see a success page with your email — paste it here.</small>
          </div>
        </section>
        <section id="flow" className={`card section-flow hide`}>{/* Auto flow hidden unless needed later */}<AutoFlow userEmail={userEmail} /></section>
        <section id="availability" className={`card section-availability ${activeSection==='availability'? 'show':'hide'}`}>
          <AvailabilityChecker userEmail={userEmail} onSelectSlot={(slot)=>{ setPrefillSlot(slot); setProgress(p=>({...p, slotChosen:true})); }} setProgress={setProgress} />
        </section>
        <section id="mail" className={`card section-mail ${activeSection==='mail'? 'show':'hide'}`}>
          <MailSender userEmail={userEmail} prefillSlot={prefillSlot} onSent={()=> setProgress(p=>({...p, emailSent:true}))} />
        </section>
        <section id="replies" className={`card section-replies ${activeSection==='replies'? 'show':'hide'}`}>
          <ReplyReader userEmail={userEmail} />
        </section>
        <section id="schedule" className={`card section-schedule ${activeSection==='schedule'? 'show':'hide'}`}>
          <Scheduler userEmail={userEmail} prefill={prefillSlot} />
        </section>
      </main>
    </div>
  );
}
