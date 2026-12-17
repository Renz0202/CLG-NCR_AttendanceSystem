import Image from "next/image";
import clgLogo from "../../asset/img/CLG LOGO NCR.jpg";

// Shared source of truth for branding used on authentication pages.
export default function AuthBranding() {
  return (
    <section className="login-visual">
      <div className="login-visual-content">
        <div className="login-logo-frame">
          <Image src={clgLogo} alt="CLG logo" width={112} height={112} priority />
        </div>
        <div className="eyebrow light">CHURCH OF THE LIVING GOD - NCR</div>
        <h1>Attendance System</h1>
        <blockquote className="login-verse">
          “If I am delayed, you will know how people ought to conduct themselves in God’s household, which is the CHURCH OF THE LIVING GOD, the pillar and foundation of the truth.”
          <cite>— 1 Timothy 3:15</cite>
        </blockquote>
      </div>
      <div className="login-visual-footer"><span>CLG-NCR</span><span>© Renz Emmanuel Castro</span></div>
    </section>
  );
}
