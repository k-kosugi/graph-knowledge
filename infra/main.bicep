targetScope = 'subscription'

@description('azd environment name; tags the resource group so azd can find it.')
param environmentName string = 'knowledge-graph'

@description('Region for all resources.')
param location string = 'swedencentral'

@description('Resource group name.')
param resourceGroupName string = 'rg-${environmentName}'

@description('Object ID of the operator (signed-in user) that receives data-plane roles.')
param operatorObjectId string

@description('App image. A placeholder on the first provision; `azd deploy` builds the real image and later provisions reuse it.')
param appImage string = 'mcr.microsoft.com/dotnet/samples:aspnetapp'

var tags = {
  SecurityControl: 'Ignore'
  CostContorol: 'Ignore'
  'azd-env-name': environmentName
}

resource rg 'Microsoft.Resources/resourceGroups@2024-03-01' = {
  name: resourceGroupName
  location: location
  tags: tags
}

module resources 'resources.bicep' = {
  name: 'knowledge-graph-resources'
  scope: rg
  params: {
    location: location
    operatorObjectId: operatorObjectId
    tags: tags
    appImage: appImage
  }
}

output AZURE_RESOURCE_GROUP string = rg.name
output AZURE_CONTAINER_REGISTRY_ENDPOINT string = resources.outputs.containerRegistryLoginServer
output resourceGroup string = rg.name
output storageAccount string = resources.outputs.storageAccountName
output searchService string = resources.outputs.searchServiceName
output searchEndpoint string = resources.outputs.searchEndpoint
output foundryEndpoint string = resources.outputs.foundryEndpoint
output contentUnderstandingEndpoint string = resources.outputs.contentUnderstandingEndpoint
output containerAppsEnvironment string = resources.outputs.containerAppsEnvironmentName
output containerRegistry string = resources.outputs.containerRegistryName
output containerRegistryLoginServer string = resources.outputs.containerRegistryLoginServer
output containerApp string = resources.outputs.containerAppName
output containerAppUrl string = resources.outputs.containerAppUrl
