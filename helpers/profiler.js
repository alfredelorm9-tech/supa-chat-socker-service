const fs = require('fs');

const startProfiling = () => {
  const env = process.env.NODE_ENV;

  // CPU Profiling (for local/staging)
  if (process.env.ENABLE_CPU_PROFILING === 'true') {
    console.log(`[${env}] CPU profiling started...`);
    import('pprof').then(pprof => {
      const durationMillis = 30 * 1000;
      setTimeout(async () => {
        const profile = await pprof.time.profile({
          durationMillis
        });
        const profileName = `cpu-profile-${Date.now()}.pb.gz`;
        const buffer = await pprof.encode(profile);
        fs.writeFileSync(profileName, buffer);
        console.log(`CPU profile saved: ${profileName}`);
      }, 5000);
    });
  }

  // Memory Profiling
  if (process.env.ENABLE_MEMORY_PROFILING === 'true') {
    console.log(`[${env}] Memory profiling enabled...`);
    // Example placeholder for heap snapshots:
    // const heapdump = require('heapdump');
    // setInterval(() => {
    //   const file = `./heapdump-${Date.now()}.heapsnapshot`;
    //   heapdump.writeSnapshot(file);
    //   console.log(`Heap snapshot written to ${file}`);
    // }, 60 * 1000);
  }

  // Application Monitoring (Production)
  // if (process.env.ENABLE_APM === 'true') {
  //   console.log(`[${env}] APM enabled`);
  //   require('elastic-apm-node').start({
  //     serviceName: 'node-service',
  //     serverUrl: process.env.APM_SERVER_URL,
  //     secretToken: process.env.APM_SECRET_TOKEN
  //   });
  // }
};

// ✅ Export using CommonJS
module.exports = { startProfiling };
