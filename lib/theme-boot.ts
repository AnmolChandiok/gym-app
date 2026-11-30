/** Runs before the first paint (inlined in <head>) so the page never flashes the wrong theme. */
export const themeBootScript = `try{var t=localStorage.getItem("gym-theme");if(t==="light"||t==="dark")document.documentElement.setAttribute("data-theme",t)}catch(e){}`;
