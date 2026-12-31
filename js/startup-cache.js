'use strict';
(function(root){
  function createStartupCache({now=Date.now,ttl=5000,timeout=6000}={}){
    let epoch=0,identity='',bundle=null,expires=0,pending=null;
    const fields={getStudents:'students',getRoster:'roster',getSeats:'seats',cleanLeaves:'leaves',getDuty:'duty',classControl:'controlDuty'};
    function reset(key=''){epoch++;identity=key;bundle=null;pending=null;expires=0;}
    function seed(value,key){if(identity!==key)reset(key);if(value?.ok){bundle=value;expires=now()+ttl;}}
    function prepare(key,load){
      if(identity!==key)reset(key);
      if(bundle&&now()<expires)return;
      if(pending)return pending;
      const version=epoch;
      let timer;
      const task=Promise.race([Promise.resolve().then(load),new Promise(resolve=>{timer=setTimeout(resolve,timeout);})]).then(value=>{if(epoch===version&&identity===key)seed(value,key);}).catch(()=>{}).finally(()=>{clearTimeout(timer);if(pending===task)pending=null;});
      pending=task;return task;
    }
    async function read(action,payload,key){
      if(identity!==key||!fields[action])return;
      const version=epoch;if(pending)await pending;
      if(epoch!==version||identity!==key||!bundle||now()>=expires)return;
      const value=bundle[fields[action]];if(!value?.ok)return;
      if(action==='classControl'){
        if(Object.keys(payload).length!==1||payload.command?.act!=='duty'||Object.keys(payload.command).length!==1)return;
      }else if(action==='cleanLeaves'){
        if(payload.date&&payload.date!==value.date)return;
        if(Object.keys(payload).some(k=>k!=='date'))return;
      }else if(Object.keys(payload).length)return;
      return JSON.parse(JSON.stringify(value));
    }
    return {reset,seed,prepare,read};
  }
  if(typeof module==='object'&&module.exports)module.exports={createStartupCache};
  else root.ClassroomStartup={createStartupCache};
})(typeof window==='object'?window:globalThis);
