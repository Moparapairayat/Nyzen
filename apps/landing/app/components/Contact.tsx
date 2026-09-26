import { ContactForm } from './ContactForm';
import { Reveal } from './Reveal';
import { SectionHead } from './SectionHead';
import { IconBriefcase, IconChat, IconMail } from './icons';

const EMAIL = 'hello@nyzen.one';

/** Ways to reach NyZen, and the message form that goes straight to the team's inbox. */
export function Contact() {
  return (
    <section className="section section-dark contact-section" id="contact">
      <div className="section-glow" aria-hidden />
      <div className="container contact-grid">
        <div className="contact-info">
          <SectionHead
            index="09"
            label="Contact"
            dark
            title={
              <>
                Talk to <em>a real person.</em>
              </>
            }
            sub="Questions before you join, help with your account, or an idea to build together, we read everything."
          />
          <div className="contact-ways">
            <Reveal glow className="contact-way">
              <span className="control-icon">
                <IconMail size={20} />
              </span>
              <span>
                <b>Email us</b>
                <a href={`mailto:${EMAIL}`}>{EMAIL}</a>
              </span>
            </Reveal>
            <Reveal glow className="contact-way" delay={0.05}>
              <span className="control-icon">
                <IconChat size={20} />
              </span>
              <span>
                <b>Already a member?</b>
                <small>Open Help &amp; support in the app for the fastest reply.</small>
              </span>
            </Reveal>
            <Reveal glow className="contact-way" delay={0.1}>
              <span className="control-icon">
                <IconBriefcase size={20} />
              </span>
              <span>
                <b>Business &amp; partnerships</b>
                <small>Banks, merchants and platforms, choose that topic in the form.</small>
              </span>
            </Reveal>
          </div>
        </div>

        <Reveal className="contact-form-wrap" delay={0.1}>
          <ContactForm inbox={EMAIL} />
        </Reveal>
      </div>
    </section>
  );
}
