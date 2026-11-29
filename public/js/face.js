/** Face recognition descriptor is held in memory only until the API request. */
const NovaFace=(()=>{
  const MODEL_URL='https://cdn.jsdelivr.net/gh/justadudewhohacks/face-api.js@master/weights';
  let stream=null,active=false,modelsReady=false,modelPromise=null,generation=0;
  const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  async function loadModels(){
    if(!window.faceapi)throw new Error('โหลด face-api.js ไม่ได้ กรุณาตรวจอินเทอร์เน็ตแล้วลองใหม่');
    if(!modelsReady){
      if(!modelPromise)modelPromise=Promise.all([
        window.faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_URL),
        window.faceapi.nets.faceLandmark68Net.loadFromUri(MODEL_URL),
        window.faceapi.nets.faceRecognitionNet.loadFromUri(MODEL_URL)
      ]).then(()=>{modelsReady=true;}).catch(error=>{modelPromise=null;throw error;});
      await modelPromise;
    }
  }
  async function start(video,onStatus,options={}){
    if(active)throw new Error('กล้องกำลังทำงาน');
    if(!window.isSecureContext||!navigator.mediaDevices?.getUserMedia)throw new Error('ต้องเปิดเว็บผ่าน HTTPS และอนุญาตกล้อง');
    active=true;
    const current=++generation, running=()=>active&&generation===current;
    try{
      const ready=loadModels().then(()=>null,error=>error);
      onStatus('กำลังเปิดกล้อง…');
      const opened=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:'user',width:{ideal:640},height:{ideal:480}}});
      if(!running()){opened.getTracks().forEach(track=>track.stop());throw new Error('ยกเลิกการสแกน');}
      stream=opened;
      video.srcObject=stream;await video.play();
      const delay=Math.max(0,Math.min(15,Number(options.delaySeconds??5)||0));
      const scanAt=Date.now()+delay*1000;
      onStatus('กำลังโหลดโมเดลใบหน้า…');
      const modelError=await ready;if(modelError)throw modelError;if(!running())throw new Error('ยกเลิกการสแกน');
      for(let ms=Math.min(delay*1000,scanAt-Date.now());ms>0;ms=Math.min(ms-1000,scanAt-Date.now())){
        onStatus(`กล้องพร้อม เริ่มสแกนใน ${Math.ceil(ms/1000)} วินาที`);
        await pause(Math.min(1000,ms));if(!running())throw new Error('ยกเลิกการสแกน');
      }
      const requiredSamples=options.samples===2?2:1;
      const samples=[],deadline=Date.now()+60000;
      const faceapi=window.faceapi;
      const normal=new faceapi.TinyFaceDetectorOptions({inputSize:320,scoreThreshold:0.5});
      const detailed=new faceapi.TinyFaceDetectorOptions({inputSize:416,scoreThreshold:0.5});
      let misses=0,detailFrames=0;
      while(running()&&Date.now()<deadline){
        if(video.readyState>=2){
          const useDetail=detailFrames>0||misses>=2;
          const faces=await faceapi.detectAllFaces(video,useDetail?detailed:normal).withFaceLandmarks().withFaceDescriptors();
          if(!running())break;
          if(detailFrames>0)detailFrames--;
          if(faces.length){
            if(useDetail&&misses>=2)detailFrames=3;
            misses=0;
          }else{
            misses=useDetail?0:misses+1;
            if(useDetail)detailFrames=0;
          }
          options.onFaces?.(faces);
          if(options.track){
            const result=await options.track(faces,running);
            if(!running())break;
            if(result)return result;
            await pause(170);
            continue;
          }
          if(faces.length===1&&faces[0].descriptor?.length===128){
            samples.push(Array.from(faces[0].descriptor));
            onStatus(`พบใบหน้า 1 คน (${samples.length}/${requiredSamples})`);
            if(samples.length>=requiredSamples)return requiredSamples===1?samples[0]:samples[0].map((value,i)=>(value+samples[1][i])/2);
          }else{samples.length=0;onStatus(faces.length>1?'พบหลายใบหน้า กรุณาอยู่ในกรอบเพียงคนเดียว':'จัดใบหน้าให้อยู่กลางกรอบ');}
        }
        await pause(200);
      }
      if(!running())throw new Error('ยกเลิกการสแกน');
      throw new Error('ครบเวลาสแกน 1 นาที กรุณาลองใหม่');
    }finally{if(generation===current)stop();}
  }
  function stop(){generation++;active=false;if(stream){stream.getTracks().forEach(track=>track.stop());stream=null;}}
  return {start,stop,preload:loadModels};
})();
