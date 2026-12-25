// Source colors stay fixed on the label chips, even at the lightest paper tint.
export const markColors={SF:'#2b5ec3',SM:'#c43340',GF:'#9a6900',GM:'#783cb9',other:'#465b76'};

export function tintColor(hex,percent){
  const rgb=hex.slice(1).match(/../g).map(pair=>Math.round(255+(parseInt(pair,16)-255)*percent/100));
  const light=rgb.reduce((sum,ch,i)=>{
    const x=ch/255;
    return sum+[.2126,.7152,.0722][i]*(x<=.04045?x/12.92:((x+.055)/1.055)**2.4);
  },0);
  // Switch ink before white becomes unreadable. Never tween the text through grey.
  return {fill:'rgb('+rgb.join(', ')+')',ink:light<=.18?'#fff':'#000'};
}
