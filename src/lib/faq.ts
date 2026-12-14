/**
 * Questions and answers shown on the home screen.
 * The visible FAQ and its FAQPage JSON-LD are both built from this list, so they always match.
 * Answers are plain text: no HTML, no markdown.
 */

export type Faq = { q: string; a: string };

export const FAQ: Faq[] = [
  {
    q: "Is Myla free?",
    a: "Yes. You don't need an account and nothing is locked behind a payment. The optional AI planning runs on your own OpenRouter, Google Gemini or Puter account, and those services set their own free limits.",
  },
  {
    q: "Does my logo get uploaded anywhere?",
    a: "No. Myla reads the SVG, builds the animation and renders the export inside your browser tab, and it has no server to upload to. There is one exception you control: if you connect an AI account for the “Describe it” style, Myla sends that provider a text description of your logo's shapes (how many parts, where they sit, how curved they are) along with the idea you typed. The SVG file itself is not sent.",
  },
  {
    q: "What files can I use?",
    a: "An SVG file up to 8 MB. Drop it on the page, choose it from your computer, or paste SVG code with Ctrl+V (Cmd+V on a Mac). PNG and JPG logos won't work because there are no vector paths to measure. Export the logo as SVG from Figma, Illustrator or whichever tool you drew it in.",
  },
  {
    q: "Why is the text in my logo missing?",
    a: "The SVG still contains live text, and a browser can't read the outlines of a font it may not have. Convert the text to shapes and export again. In Figma, select the text and choose Flatten. In Illustrator, choose Type, then Create Outlines.",
  },
  {
    q: "What is a logo construction grid?",
    a: "It is the drawing that shows the geometry behind a logo: the guide lines its edges sit on, the circles that form its curves, the angles of its cuts and, for a wordmark, type metrics such as baseline and x-height. Designers put it in brand guidelines and case studies to show that the shapes were drawn on purpose. Myla measures those from your SVG and animates them.",
  },
  {
    q: "Can I compare an old logo with a new one?",
    a: "Yes. Load the old version, then add the new one as the after file. Two styles are made for this: Before → After morphs each change into place with close-ups, and Quick cuts flips between the two versions. Fine-tuning and Letter by letter also accept a pair.",
  },
  {
    q: "Can I fix a guide or circle the tool got wrong?",
    a: "Yes. Press G to edit the guides. You can move, hide or add guide lines and circles, and the animation rebuilds around your changes.",
  },
  {
    q: "Can I use the export in client or commercial work?",
    a: "The animation is made from your own logo, and Myla adds no watermark or branding to the file. Whether you can use it commercially depends on your rights to the logo itself, so check with whoever owns it if that isn't you.",
  },
  {
    q: "Can I use it in After Effects, Premiere or Resolve?",
    a: "Yes. Choose Video, then save it as a PNG sequence with a transparent background and import the frames as an image sequence. You can export the logo and the construction lines as separate layers, and download each step of the animation as markers: a Resolve EDL, a CSV, YouTube chapters or JSON.",
  },
  {
    q: "What does Myla stand for?",
    a: "Make Your Logo Animate. That's the whole job: you bring an SVG logo and Myla animates how it was built.",
  },
];

/** schema.org FAQPage built from the same list the page shows. */
export function faqJsonLd(items: Faq[] = FAQ) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: items.map((f) => ({
      "@type": "Question",
      name: f.q,
      acceptedAnswer: { "@type": "Answer", text: f.a },
    })),
  };
}
