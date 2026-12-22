// Original four-chord electric piano motif. No samples or third-party recordings.
import {writeFileSync} from 'node:fs';
export function score(file,seconds){
  const rate=48000, data=new Float32Array(seconds*rate*2), beat=.5;
  const note=(midi,when,len,level,pan=0,soft=false)=>{
    const f=440*Math.pow(2,(midi-69)/12), start=Math.round(when*rate);
    for(let j=0;j<len*rate && start+j<rate*seconds;j++){
      const t=j/rate, a=2*Math.PI*f*t;
      const env=(1-Math.exp(-t*(soft?8:150)))*Math.exp(-t*(soft?1.1:2.9))*Math.min(1,(len-t)*8);
      const val=level*env*(Math.sin(a)+.18*Math.sin(a*2.003)+.07*Math.sin(a*3.01)*Math.exp(-t*7));
      data[(j+start)*2]+=val*(1-pan);data[(j+start)*2+1]+=val*(1+pan);
    }
  };
  const chords=[[38,57,61,66],[45,56,61,64],[47,54,57,62],[43,54,59,62]];
  const motif=[[74,78,81,76],[73,76,83,81],[78,74,73,69],[71,73,74,81]];
  for(let i=0;i<Math.ceil(seconds/2);i++){
    const end=(i+1)*2>=seconds,k=end?0:i%4;
    chords[k].forEach((n,j)=>note(n,i*2+j*.037,2.65,j?.055:.18,(j-1)*.15,true));
    motif[k].forEach((n,j)=>{
      if(end && j>0 || i%3===1 && j===2)return;
      note(n,i*2+[0,.75,1.5,3][j]*beat,1.5,.10,[.13,-.21,.2,0][j]);
    });
    if(i && !end)note(chords[k][0]+12,i*2+1.25,.8,.074);
  }
  for(let i=0;i<data.length;i++){
    if(i>17280)data[i]+=.17*data[i-17280];
    data[i]=Math.tanh(data[i]*1.42)*Math.min(1,(data.length-i)/74000);
  }
  writeFileSync(file,new Uint8Array(data.buffer));
}
