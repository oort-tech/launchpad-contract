let fs = require('fs')
let path = require('path')

const allContractName = [
  { name: 'Launchpad', dir: '' }
]

const filePath = path.resolve(__dirname, `../abi`)
const utility = {
  start() {
    utility.init()
    utility.writer()
  },
  // mkdir
  init() {
    if (!fs.existsSync(filePath)) {
      console.log('ABI FILE: CREATE...')
      fs.mkdirSync(filePath)
    }
  },
  // write
  writer() {
    console.log('ABI FILE: START...')
    for (let index = 0; index < allContractName.length; index++) {
      const element = allContractName[index]
      // get ABI source
      const dir = element.dir ? `/${element.dir}` : ''
      const abiFile = require(`../artifacts/contracts${dir}/${element.name}.sol/${element.name}.json`)
      fs.writeFileSync(path.resolve(filePath, `${element.name}.json`), JSON.stringify(abiFile.abi, null, 2))
    }

    console.log('ABI FILE: END')
  },
}
utility.start()
