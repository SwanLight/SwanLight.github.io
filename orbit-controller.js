// Only deliberate input moves the orbit. A transition never queues extra moves.
export function createOrbitController({count,onMove}){
  let index=0,moving=false;
  function move(next,delta){
    if(moving||next===index)return false;
    moving=true;index=next;onMove({index,delta});return true;
  }
  function step(direction){const d=Math.sign(direction);if(!d)return false;return move((index+d+count)%count,d);}
  return {
    get state(){return {index,moving};},
    finish(){moving=false;},
    step,
    select(next){if(!Number.isInteger(next)||next<0||next>=count)return false;let delta=(next-index+count)%count;if(delta>count/2)delta-=count;return move(next,delta);}
  };
}
