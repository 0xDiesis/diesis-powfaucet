import fs from 'fs';
import path from 'path';
import webpack from 'webpack';
import webpackConfig from './webpack.config.js';

const distDir = path.join(import.meta.dirname, 'dist');
const staticDir = path.join(import.meta.dirname, '..', 'static');
const assets = [
  ['css', 'powfaucet.css'],
  ['js', 'powfaucet.js'],
  ['js', 'powfaucet-worker-sc.js'],
  ['js', 'powfaucet-worker-cn.js'],
  ['js', 'powfaucet-worker-a2.js'],
  ['js', 'powfaucet-worker-nm.js'],
];

fs.rmSync(distDir, { recursive: true, force: true });
fs.mkdirSync(distDir);

(new Promise((resolve, reject) => {
  console.log("Building pow-faucet-client...");
  let compiler = webpack(webpackConfig);
  compiler.options.stats = { modulesSpace: 999 };
  compiler.run((err, res) => {
    if (err)
      return reject(err);
    fs.writeFileSync(path.join(distDir, "webpack-stats.json"), JSON.stringify(res.toJson({
      assets: false,
      hash: true,
    })));

    if (res.hasErrors())
      return reject(new Error(res.toString({ colors: false })));

    resolve(res.toString({
      colors: true
    }));
  });
})).then((res) => {
  console.log(res);
  for (const [, filename] of assets) {
    fs.accessSync(path.join(distDir, filename), fs.constants.R_OK);
  }
  for (const [directory, filename] of assets) {
    const destination = path.join(staticDir, directory);
    fs.mkdirSync(destination, { recursive: true });
    fs.copyFileSync(path.join(distDir, filename), path.join(destination, filename));

    const sourceMap = path.join(distDir, `${filename}.map`);
    const destinationMap = path.join(destination, `${filename}.map`);
    if (fs.existsSync(sourceMap)) {
      fs.copyFileSync(sourceMap, destinationMap);
    } else {
      fs.rmSync(destinationMap, { force: true });
    }
  }
  console.log("finished");
}).catch((err) => {
  console.log("build failed: ", err);
  process.exit(1);
});

