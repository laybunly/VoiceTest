// Everything about you lives here. Edit this file: the 3D world, the About/Work sheets
// and the chat all read from it. Every value below is a placeholder.
window.PROFILE = {
  name: "Your Name",
  role: "Software Engineer",
  location: "Berlin, Germany",
  tagline: "I build voice agents and the tools that test them.",
  intro:
    "This is my little world: the places I've called home, the memories I keep, and the work I've made along the way.",
  about:
    "I'm a developer who enjoys turning messy real-world problems into simple, reliable software. " +
    "Lately I've been focused on conversational AI and making voice agents trustworthy before they reach customers.",
  skills: ["JavaScript / TypeScript", "Python", "Voice & conversational AI", "Salesforce", "Testing & QA automation"],
  experience: [
    { title: "Software Engineer", org: "Company A", period: "2023 – now" },
    { title: "Junior Developer", org: "Company B", period: "2021 – 2023" },
  ],
  education: "B.Sc. Computer Science",
  hobbies: ["Hiking", "Photography", "Cooking"],
  languages: ["English", "German"],
  contact: {
    email: "you@example.com",
    github: "https://github.com/laybunly",
    linkedin: "",
  },
  resumeUrl: "", // link to a PDF of your CV; leave empty to hide the Résumé button

  // Later: URL of the AI chat function. Empty = built-in keyword answers.
  chatEndpoint: "",

  // Your character's colours.
  avatar: { shirt: "#d4553f", pants: "#3b4258", skin: "#f0c8a0", hair: "#2b2118" },

  // One island per place, in the order you lived there.
  // landmark: "windmill" | "tower" | "lighthouse" | "skyline" | "ferris"
  places: [
    {
      name: "Hometown",
      period: "Where it all started",
      landmark: "windmill",
      memories: [
        { title: "Summer fields", text: "Long summer evenings on my bike, racing the sunset home." },
      ],
    },
    {
      name: "Uni Town",
      period: "Studies",
      landmark: "tower",
      memories: [
        { title: "The library at 2am", text: "Where I fell in love with programming, one bug at a time." },
      ],
    },
    {
      name: "Harbor City",
      period: "First job",
      landmark: "lighthouse",
      memories: [{ title: "The harbor walk", text: "My favourite place to think through a hard problem." }],
    },
    {
      name: "Berlin",
      period: "Now",
      landmark: "skyline",
      memories: [{ title: "Sunday flea markets", text: "Old cameras, good coffee and too many records." }],
    },
  ],

  // Projects appear as red pins on the island named in `place`.
  projects: [
    {
      name: "VoiceTest",
      role: "Creator · 2026",
      description: "A CLI that phones voice agents like a real customer and checks the call against acceptance criteria.",
      link: "https://github.com/laybunly/VoiceTest",
      place: "Berlin",
    },
    {
      name: "Project Two",
      role: "Software Engineer · Company A",
      description: "Short description of another thing you built.",
      link: "",
      place: "Harbor City",
    },
    {
      name: "Thesis project",
      role: "Student",
      description: "What you built or researched during your studies.",
      link: "",
      place: "Uni Town",
    },
  ],
};
