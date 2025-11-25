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
import { FiCalendar, FiUsers, FiMail, FiMessageCircle, FiZap, FiClock } from "react-icons/fi";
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

  // sync hash + smooth scroll when activeSection changes
  useEffect(() => {
    if (!activeSection) return;
    if (window.location.hash !== '#' + activeSection) {
      window.history.replaceState(null, '', '#' + activeSection);
    }
    const el = document.getElementById(activeSection);
    if (el) {
      // allow slight delay for conditional rendering
      setTimeout(()=> el.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
    }
  }, [activeSection]);

  const navItems = [
    { key:'auth', label:'Auth', icon:<FiZap /> },
    { key:'availability', label:'Availability', icon:<FiUsers /> },
    { key:'mail', label:'Mail', icon:<FiMail /> },
    { key:'replies', label:'Replies', icon:<FiMessageCircle /> },
    { key:'schedule', label:'Schedule', icon:<FiCalendar /> },
  ];

  return (
    <div className="layout">
      <aside className="sidebar">
        <div className="brand">🗓️ Scheduler Pro</div>
        <nav className="nav">
          {navItems.map(item => (
            <button
              key={item.key}
              className={"nav-btn" + (activeSection===item.key? " active":"")}
              onClick={()=> setActiveSection(item.key)}
            >{item.icon}<span>{item.label}</span></button>
          ))}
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
        {activeSection === 'auth' && (
          <section id="auth" className="card section-auth">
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
        )}
        {activeSection === 'availability' && (
          <section id="availability" className="card section-availability">
            <AvailabilityChecker userEmail={userEmail} onSelectSlot={(slot)=>{ setPrefillSlot(slot); setProgress(p=>({...p, slotChosen:true})); }} setProgress={setProgress} setActiveSection={setActiveSection} />
          </section>
        )}
        {activeSection === 'mail' && (
          <section id="mail" className="card section-mail">
            <MailSender userEmail={userEmail} prefillSlot={prefillSlot} onSent={()=> setProgress(p=>({...p, emailSent:true}))} />
          </section>
        )}
        {activeSection === 'replies' && (
          <section id="replies" className="card section-replies">
            <ReplyReader userEmail={userEmail} />
          </section>
        )}
        {activeSection === 'schedule' && (
          <section id="schedule" className="card section-schedule">
            <Scheduler userEmail={userEmail} prefill={prefillSlot} />
          </section>
        )}
      </main>
    </div>
  );
}
