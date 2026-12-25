import React from 'react';
const symbols={
  scissors:<><circle cx="6" cy="17" r="3"/><circle cx="18" cy="17" r="3"/><path d="M4 3l12 12M20 3 8 15"/></>,
  roller:<path d="M3 4h14v7H3zM17 7h4v7h-9v3m-2 0h4v5h-4z"/>,
  lines:<path d="M4 5h1m4 0h11M4 12h1m4 0h11M4 19h1m4 0h11"/>,
  paragraph:<path d="M4 5h16M4 10h16M4 15h16M4 20h10"/>,
  eye:<><path d="M2 12q10-16 20 0-10 16-20 0Z"/><circle cx="12" cy="12" r="3"/></>,
  eyeOff:<><path d="m3 3 18 18M9 6q7-2 13 6l-3 4M6 7q-2 1-4 5 6 9 14 5M10 10a3 3 0 0 0 4 4"/></>,
  lock:<><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 1 1 8 0v3M12 14v3"/></>,
  projector:<><rect x="2" y="3" width="20" height="14" rx="1.5"/><path d="M12 17v4M6 21h12"/><path d="M10 7v6l5-3z" fill="currentColor"/></>,
  menu:<path d="M3 5h18M3 12h18M3 19h18"/>,
  home:<path d="m2 11 10-9 10 9M5 9v12h5v-7h4v7h5V9"/>,
  todo:<><rect x="4" y="4" width="16" height="18" rx="2"/><path d="M8 2v4m8-4v4m-8 7 3 3 5-6"/></>,
  folder:<path d="M3 20V4h7l2 3h9v13ZM3 10h18"/>,
  signup:<><circle cx="9" cy="7" r="4"/><path d="M2 21v-2c0-7 14-7 14 0v2M20 6v6m-3-3h6"/></>,
  users:<><circle cx="9" cy="7" r="4"/><path d="M2 21v-2c0-7 14-7 14 0v2ZM16 3c5 0 5 8 0 8m2 4q4 1 4 6"/></>,
  user:<><circle cx="12" cy="7" r="4"/><path d="M4 21v-2c0-7 16-7 16 0v2Z"/></>,
  login:<path d="M10 3h9a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-9M3 12h12m-5-5 5 5-5 5"/>,
  chevron:<path d="m6 9 6 6 6-6"/>,
  teach:<path d="m1 8 11-5 11 5-11 5Zm4 2v7q7 6 14 0v-7m3-1v7"/>,
  pen:<path d="m3 21 1-5L17 3q1-1 2 0l2 2q1 1 0 2L8 20Zm11-15 4 4"/>,
  judge:<path d="m3 19 10-10 2 2L5 21l-2-2ZM8 6l3-3 10 10-3 3Zm-1 1 5-5m5 15 5-5M12 21h10"/>,
  analysis:<><circle cx="12" cy="5" r="3"/><circle cx="5" cy="18" r="3"/><circle cx="19" cy="18" r="3"/><path d="m10 8-4 7m8-7 4 7M8 18h8"/></>,
  back:<path d="M4 12h16M10 6l-6 6 6 6"/>,
  refresh:<path d="M21 4v6h-6m6 0a9 9 0 1 0-1 7"/>,
  final:<path d="M10 21H4V3h11l5 5v3m-6-8v6h6M8 12h5m-5 4h2m3 2 3 3 6-7"/>,
};
const paths={book:<><path d="M12 5c-3-2-6-2-9-1v14c3-1 6-1 9 1 3-2 6-2 9-1V4c-3-1-6-1-9 1Z"/><path d="M12 5v14"/></>,file:<><path d="M14 2H5v20h14V7Z"/><path d="M14 2v5h5M8 11h8M8 15h8"/></>,graph:<><rect x="2" y="3" width="6" height="5" rx="1"/><rect x="16" y="15" width="6" height="5" rx="1"/><path d="M8 6h10v9M5 8v10h11"/></>,chart:<><path d="M4 20V12M10 20V6M16 20V3M22 20H2"/></>,save:<><path d="M4 3h14l3 3v15H3V3ZM7 3v6h10V3M7 21v-8h10v8"/></>,send:<><path d="m22 2-7 20-4-9-9-4Z"/><path d="m11 13 11-11"/></>,plus:<path d="M12 5v14M5 12h14"/>,undo:<><path d="m8 4-5 5 5 5M3 9h11a6 6 0 0 1 0 12"/></>,redo:<><path d="m16 4 5 5-5 5M21 9H10a6 6 0 0 0 0 12"/></>,trash:<><path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7"/></>,check:<path d="m5 12 4 4L19 6"/>,arrow:<path d="M4 12h16m-5-5 5 5-5 5"/>,upload:<><path d="M12 16V3m-5 5 5-5 5 5M4 15v6h16v-6"/></>,download:<><path d="M12 3v13m-5-5 5 5 5-5M4 17v4h16v-4"/></>,info:<><circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7v1"/></>,close:<path d="m6 6 12 12M6 18 18 6"/>,scale:<><path d="M12 3v18M5 21h14M4 7h16M6 7l-4 8h8ZM18 7l-4 8h8Z"/></>};
export default function Icon({name,size=18}){return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">{symbols[name]||paths[name]||paths.file}</svg>}
