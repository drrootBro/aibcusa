export async function onRequestPost(context) {
  try {
    const body = await context.request.json();
    const answers = body.answers;

    if (!Array.isArray(answers) || answers.length !== 10) {
      return new Response(JSON.stringify({ error: "Please answer all 10 questions." }), {
        status: 400,
        headers: { "Content-Type": "application/json" }
      });
    }

    const dimensions = [
      {
        id: "D1",
        name: "Body Signals",
        shortDesc: "How you react to normal physical discomfort.",
        oneSmallShift: "Set a strict 48-hour 'No Symptom Search' rule whenever you notice a minor twinge, and redirect your attention to one concrete physical task.",
        feedback: {
          normal: "You treat objective medical reassurance and physical recovery as reliable data. Instead of catastrophizing normal fatigue or random aches, you let your body do its job and move on. This is a grounded, resilient baseline—no adjustment needed.",
          edge: "Even when your body is clearly bouncing back, a subtle habit of monitoring or googling symptoms lingers in the background. You aren't panicking, but checking for reassurance actually keeps the worry alive longer than the discomfort itself. Catching that urge early will save you hours of quiet mental drain.",
          reset: "Your brain is overriding objective evidence of recovery and treating normal physical fluctuations as an unresolved threat. Repeated body-scanning and symptom searching create a feedback loop: the more you look for danger, the louder normal bodily sensations feel. Breaking the checking habit—not finding more certainty—is what restores calm."
        }
      },
      {
        id: "D2",
        name: "Loop Thinking",
        shortDesc: "How fast you drop minor, solved mistakes.",
        oneSmallShift: "Close the loop physically: set up one 2-minute preventive fix (like autopay or a calendar reminder), then consciously declare the case closed.",
        feedback: {
          normal: "You separate a brief, solved mistake from your overall competence. Feeling annoyed for a few minutes, fixing it, and closing the mental tab the same day shows a healthy emotional half-life. You don't pay twice for the same error.",
          edge: "Logically you know the issue is resolved, yet your mind keeps replaying the mistake for a day or two as if re-examining it will undo it. This mild rumination doesn't derail your life, but it quietly taxes your focus and turns a small administrative hiccup into unnecessary self-friction.",
          reset: "Your mind is treating a closed, low-stakes error as an active crisis—stretching a $35 mistake into days or weeks of self-criticism. When a single slip snowballs into 'I always mess things up,' the real cost is no longer the mistake itself, but the ongoing mental tax you keep charging yourself."
        }
      },
      {
        id: "D3",
        name: "Social Sensitivity",
        shortDesc: "How you read brief or ambiguous messages.",
        oneSmallShift: "Take people's stated explanation at face value unless there is a repeated pattern; stop re-reading past texts once the conversation moves on.",
        feedback: {
          normal: "You default to a balanced, realistic interpretation of brief messages and update your read effortlessly once new context arrives. You don't burn energy decoding tone where none was intended—a strong foundation for low-drama relationships.",
          edge: "You accept the explanation on the surface, but a faint doubt lingers for a day or two while you mentally replay the exchange. That slight hyper-awareness of tone is common, though reminding yourself that 'short usually just means busy' will help you let go faster.",
          reset: "Ambiguous social cues are triggering a disproportionate threat response that sticks around even after clear reassurance. Re-reading old messages or quietly pulling back protects you from imagined rejection in the short term, but over time it creates distance where there wasn't a real conflict."
        }
      },
      {
        id: "D4",
        name: "Low Light",
        shortDesc: "How you bounce back from low-energy days.",
        oneSmallShift: "Don't wait for motivation to return—pick one 5-minute physical task (make the bed, step outside, wash two dishes) to restart momentum.",
        feedback: {
          normal: "You recognize that human energy naturally fluctuates and allow yourself a flat, unproductive weekend without turning it into a moral failure. Because you don't add guilt on top of fatigue, your momentum returns naturally.",
          edge: "You recover fairly quickly, but a layer of self-annoyance about 'wasting' the weekend slows your rebound by a day or two. Treating low-energy days as routine maintenance rather than a personal lapse will help your drive come back faster.",
          reset: "A single low-energy weekend is triggering a guilt-and-withdrawal spiral that drags your mood down for days or weeks. When you wait to 'feel motivated' before acting, inertia deepens; rebuilding momentum here starts with tiny, low-friction physical actions rather than self-criticism."
        }
      },
      {
        id: "D5",
        name: "Inner Alarm",
        shortDesc: "How quickly you relax after a false alarm.",
        oneSmallShift: "After a false alarm, do a 60-second physical reset (stand up, roll your shoulders, exhale slowly) to signal to your nervous system that the alert is over.",
        feedback: {
          normal: "A brief spike of tension before an ambiguous call is completely normal—what matters is your off-switch. Your nervous system stands down the moment the all-clear arrives, keeping false alarms from spilling into the rest of your day.",
          edge: "Your rational mind registers that everything is fine, yet your body stays slightly wound up for an hour or two afterward. That residual hum is just leftover adrenaline; a deliberate physical exhale helps your nervous system catch up with reality.",
          reset: "Your internal threat system is staying locked in high-alert mode long after the false alarm has been cleared. Bracing for the next bad notification keeps your baseline stress artificially high and drains your daily calm even when nothing is actually wrong."
        }
      },
      {
        id: "D6",
        name: "Short Fuse",
        shortDesc: "How fast you cool down from minor annoyances.",
        oneSmallShift: "Give yourself a strict 2-minute 'vent timer'—after two minutes, deliberately switch your attention to music, a podcast, or your next task.",
        feedback: {
          normal: "A quick flash of irritation at rude behavior is human; letting it evaporate within minutes shows strong emotional containment. You refuse to let a stranger's one-minute discourtesy rent space in your head.",
          edge: "You cool down on your own without blowing up, though 20–30 minutes of mental grumbling still siphons off your energy. Shortening that internal replay window will keep minor daily friction from dulling your mood.",
          reset: "A trivial, one-minute annoyance is hijacking your nervous system for hours—or leaking onto people who had nothing to do with it. Once the moment passes, staying angry doesn't punish the stranger; it only extends the disruption to your own day."
        }
      },
      {
        id: "D7",
        name: "Avoidance Mode",
        shortDesc: "How you handle small, annoying tasks.",
        oneSmallShift: "Separate starting from finishing: just look up the phone number and open the bill today—the hardest part is breaking the seal.",
        feedback: {
          normal: "You accept mild administrative friction, knock the task out within a day or two, and clear it off your mental desk. Handling small hassles promptly keeps your background cognitive load remarkably light.",
          edge: "You get the task done, but putting it off for 3–5 days leaves it quietly nagging at the back of your mind. Tackling small nuisances a little earlier eliminates the low-grade dread that builds up while you wait.",
          reset: "Small, easily fixable hassles are sitting on your mental shelf for weeks—quietly draining far more energy than the 10-minute task itself would take. Avoidance gives brief relief in the moment, but it compounds into lingering stress or avoidable losses."
        }
      },
      {
        id: "D8",
        name: "Trust Guard",
        shortDesc: "How you react to last-minute plan changes.",
        oneSmallShift: "Look at the person's track record over the last year rather than one isolated cancellation before deciding to pull back.",
        feedback: {
          normal: "You feel a normal flicker of disappointment, take a genuine explanation at face value, and pivot smoothly into enjoying your unexpected free time. Your trust baseline is steady and doesn't fracture over isolated scheduling hiccups.",
          edge: "Logically you understand that urgent things happen, yet a subtle chill or defensiveness lingers for a day or two. Checking the person's overall reliability—rather than just the moment of disappointment—helps you warm back up faster.",
          reset: "Even a well-explained, well-intentioned cancellation is triggering a heavy protective wall. Pulling back for weeks or months shields you from feeling let down, but it quietly erodes close connections over normal, unavoidable life friction."
        }
      },
      {
        id: "D9",
        name: "Criticism & Ego",
        shortDesc: "How you handle fair, polite corrections.",
        oneSmallShift: "Separate the mistake from your worth: mentally say 'Good catch' to close the ego loop before your brain starts building a defense.",
        feedback: {
          normal: "Feeling a brief sting when corrected in front of others is completely human. Quickly recognizing the other person is right, fixing the error, and moving on without lingering defensiveness is a hallmark of high emotional maturity.",
          edge: "You handle the correction gracefully on the outside, but the internal sting or awkwardness lingers for a few hours. Practicing a clean mental boundary between 'I made a mistake' and 'I was put down' will shorten that recovery window.",
          reset: "Fair, polite corrections are landing like personal attacks—leaving you embarrassed, mentally building excuses, or holding a quiet grudge for days or weeks. When ego defense takes over, a routine 10-second fix turns into long-term relational tension."
        }
      },
      {
        id: "D10",
        name: "Comparison & Ego",
        shortDesc: "How you respond to a peer's big win.",
        oneSmallShift: "Treat that flash of envy as useful data: ask yourself 'What specific part of their win do I actually want for myself?' and write down one small step.",
        feedback: {
          normal: "A brief pang of envy when a peer wins big is normal human wiring. Turning that flash into genuine goodwill or mild inspiration within a day or two shows a secure sense of your own path and timeline.",
          edge: "You congratulate them sincerely, yet quiet self-comparison lingers for a week or two and makes you feel slightly behind. Anchoring back to your own priorities and pace will keep someone else's highlight reel from dulling your focus.",
          reset: "A peer's success is triggering heavy self-doubt, avoidance, or lingering bitterness that stretches across weeks or months. Because their win didn't take anything from you, staying stuck in comparison only siphons energy away from building your own momentum."
        }
      }
    ];

    let totalScore = 0;
    const results = dimensions.map((dim, idx) => {
      const score = Math.min(4, Math.max(1, Number(answers[idx]) || 1));
      totalScore += score;

      let zone = "normal";
      let label = "Normal";
      let color = "#2E7D32";
      let interpretation = dim.feedback.normal;

      if (score === 2) {
        zone = "edge";
        label = "Lingering";
        color = "#ED6C02";
        interpretation = dim.feedback.edge;
      } else if (score >= 3) {
        zone = "reset";
        label = "Needs Reset";
        color = score === 3 ? "#D32F2F" : "#B71C1C";
        interpretation = dim.feedback.reset;
      }

      return {
        id: dim.id,
        name: dim.name,
        shortDesc: dim.shortDesc,
        score,
        zone,
        label,
        color,
        interpretation,
        oneSmallShift: score >= 2 ? dim.oneSmallShift : null
      };
    });

    let overallTier = "Steady Baseline";
    let overallSummary = "Your emotional recovery speed falls comfortably within the healthy human range across most everyday triggers. You experience normal friction without letting it linger unnecessarily.";

    if (totalScore >= 16 && totalScore <= 24) {
      overallTier = "Selective Drag";
      overallSummary = "You handle most daily friction well, but a few specific triggers tend to linger longer than necessary. Focusing on the 2–3 dimensions outside the green center will give you the biggest lift in daily calm.";
    } else if (totalScore >= 25) {
      overallTier = "High Recovery Load";
      overallSummary = "Several everyday stressors are sticking around well past the event itself, quietly draining your energy. Don't try to fix everything at once—start with the 'One Small Shift' on your top 2 highest-scoring dimensions.";
    }

    const payload = {
      totalScore,
      overallTier,
      overallSummary,
      results,
      reportFooterNote: "How to Read Your Results: If you answered based on real past experiences, this report reflects your verified emotional baseline. If you answered by imagining how you'd react, treat it as your early-warning benchmark—next time a similar setback happens, compare your actual recovery time against this snapshot to see if you need an active reset.",
      disclaimer: "For self-discovery and personal reflection only. This report is not a clinical, medical, or psychological diagnosis."
    };

    return new Response(JSON.stringify(payload), {
      status: 200,
      headers: { "Content-Type": "application/json" }
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: "Invalid request format." }), {
      status: 400,
      headers: { "Content-Type": "application/json" }
    });
  }
}
