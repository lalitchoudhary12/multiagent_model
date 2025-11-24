import React from "react";

export default function DashboardProgress({ progress }) {
  const steps = [
    { key: 'auth', label: 'Auth' },
    { key: 'inputs', label: 'Inputs' },
    { key: 'availability', label: 'Availability' },
    { key: 'slotChosen', label: 'Slot Selected' },
    { key: 'emailSent', label: 'Mail Sent' }
  ];
  const completedCount = steps.filter(s => progress[s.key]).length;
  const pct = Math.round((completedCount / steps.length) * 100);
  return (
    <div className="progress-card">
      <div className="progress-header">
        <span className="progress-title">Workflow Progress</span>
        <span className="progress-percent">{pct}%</span>
      </div>
      <div className="progress-bar">
        <div className="progress-fill" style={{ width: pct + '%' }} />
      </div>
      <div className="progress-steps">
        {steps.map((s,i)=>{
          const done = progress[s.key];
          return (
            <div key={s.key} className={"p-step" + (done? ' done':'')}>{i+1}. {s.label}</div>
          );
        })}
      </div>
    </div>
  );
}
