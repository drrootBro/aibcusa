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
        oneSmallShift: "Set a 48-hour 'No Symptom Search' rule whenever you notice a minor twinge, and redirect your attention to one concrete physical task.",
        feedback: {
          normal: "You trust objective checkups and treat physical fatigue as a simple cue to rest. Healthy baseline—no adjustment needed.",
          edge: "Even after symptoms improve, a small habit of checking or googling lingers. Catch it early before it drains your day.",
          reset: "Your mind is treating normal physical recovery as an ongoing threat. Breaking the symptom-checking loop is your top priority here."
        }
      },
      {
        id: "D2",
        name: "Loop Thinking",
        shortDesc: "How fast you drop minor, solved mistakes.",
        oneSmallShift: "Close the loop physically: set up one 2-minute preventive fix (like autopay or a reminder), then consciously declare the case closed.",
        feedback: {
          normal: "You let minor, resolved mistakes stay in the past. Moving on the same day is a strong emotional recovery baseline.",
          edge: "Even after a problem is fixed, your mind likes to replay it for a day or two. It's mild, but it quietly leaks mental energy.",
          reset: "Your brain is treating a closed, minor error as an active crisis—turning a small hiccup into days or weeks of self-criticism."
        }
      },
      {
        id: "D3",
        name: "Social Sensitivity",
        shortDesc: "How you read brief or ambiguous messages.",
        oneSmallShift: "Take people's stated explanation at face value unless there is a repeated pattern; stop re-reading past texts once the chat moves on.",
        feedback: {
          normal: "You give friends the benefit of the doubt and don't over-read short replies. Very steady social baseline.",
          edge: "You mostly accept the explanation, though a slight doubt lingers for a day or two. Remind yourself that brief usually just means busy.",
          reset: "Ambiguous texts trigger a strong threat response that sticks around even after reassurance, making you pull back unnecessarily."
        }
      },
      {
        id: "D4",
        name: "Low Light",
        shortDesc: "How you bounce back from low-energy days.",
        oneSmallShift: "Don't wait for motivation to return—pick one 5-minute physical task (make the bed, step outside, wash two dishes) to restart momentum.",
        feedback: {
          normal: "You treat a low-energy weekend as normal recharging and bounce back naturally. Healthy energy regulation.",
          edge: "A little self-criticism slows your rebound by a day or two. Dropping the guilt will help your energy return faster.",
          reset: "One flat weekend easily snowballs into prolonged guilt and low momentum. Focus on tiny physical actions rather than waiting to feel inspired."
        }
      },
      {
        id: "D5",
        name: "Inner Alarm",
        shortDesc: "How quickly you relax after a false alarm.",
        oneSmallShift: "After a false alarm, do a 60-second physical reset (stand up, roll your shoulders, exhale slowly) to signal to your nervous system that the alert is over.",
        feedback: {
          normal: "You feel a normal spike of tension before checking, then switch right back to calm once it's resolved.",
          edge: "Your mind knows it's over, but your body stays slightly wound up for an hour or two. A quick physical exhale helps close the alert.",
          reset: "Your nervous system stays stuck in high-alert mode long after the false alarm is cleared, draining your daily calm."
        }
      },
      {
        id: "D6",
        name: "Short Fuse",
        shortDesc: "How fast you cool down from minor annoyances.",
        oneSmallShift: "Give yourself a strict 2-minute 'vent timer'—after two minutes, deliberately switch your attention to music, a podcast, or your next task.",
        feedback: {
          normal: "A quick flash of irritation that fades within minutes is completely normal. You don't let strangers rent space in your head.",
          edge: "You cool down on your own, though it takes 20–30 minutes of mental grumbling. Shortening that cooldown window will save you energy.",
          reset: "A one-minute annoyance is hijacking your mood for hours or spilling onto people around you. A deliberate attention switch is needed."
        }
      },
      {
        id: "D7",
        name: "Avoidance Mode",
        shortDesc: "How you handle small, annoying tasks.",
        oneSmallShift: "Separate starting from finishing: just look up the phone number and open the bill today—the hardest part is breaking the seal.",
        feedback: {
          normal: "You handle small, annoying chores within a day or two and clear them off your mind. Very clean execution.",
          edge: "You put it off for a few days while it mildly nags at you, but you still get it done. Tackling it earlier removes the background drag.",
          reset: "Small, fixable hassles sit on your mental shelf for weeks, quietly draining far more energy than the 10-minute task itself."
        }
      },
      {
        id: "D8",
        name: "Trust Guard",
        shortDesc: "How you react to last-minute plan changes.",
        oneSmallShift: "Look at the person's track record over the last year rather than one isolated cancellation before deciding to pull back.",
        feedback: {
          normal: "You accept genuine last-minute changes at face value and enjoy the unexpected free time. Secure, balanced trust baseline.",
          edge: "Logically you understand, though a small chill or guard lingers for a day or two before warming back up.",
          reset: "Even a well-explained change triggers a heavy protective wall, making you pull away for weeks or months."
        }
      },
      {
        id: "D9",
        name: "Criticism & Ego",
        shortDesc: "How you handle fair, polite corrections.",
        oneSmallShift: "Separate the mistake from your worth: mentally say 'Good catch' to close the ego loop before your brain starts building a defense.",
        feedback: {
          normal: "Feeling a brief sting is human—quickly owning the mistake, fixing it, and moving on is a sign of strong emotional maturity.",
          edge: "You handle it politely on the outside, but the internal sting lingers for a few hours. Practice separating the error from your identity.",
          reset: "Fair corrections feel like a personal attack, leaving you embarrassed, defensive, or holding a quiet grudge for days or weeks."
        }
      },
      {
        id: "D10",
        name: "Comparison & Ego",
        shortDesc: "How you respond to a peer's big win.",
        oneSmallShift: "Treat that flash of envy as useful data: ask yourself 'What specific part of their win do I actually want?' and write down one small step.",
        feedback: {
          normal: "A brief pang of envy is completely human—turning it into genuine goodwill or mild inspiration within a couple of days is very healthy.",
          edge: "You congratulate them, though quiet comparison lingers for a week or two. Refocusing on your own timeline will shorten that drag.",
          reset: "A peer's win triggers heavy self-doubt or lingering bitterness for weeks or months, pulling your energy away from your own path."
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
    let overallSummary = "Your emotional recovery speed falls comfortably within the healthy human range across most everyday triggers.";

    if (totalScore >= 16 && totalScore <= 24) {
      overallTier = "Selective Drag";
      overallSummary = "You handle most daily friction well, but a few specific triggers tend to linger longer than necessary.";
    } else if (totalScore >= 25) {
      overallTier = "High Recovery Load";
      overallSummary = "Several everyday stressors are sticking around well past the event itself. Focus on your top 2 highest-scoring areas first.";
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
