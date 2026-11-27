targetScope = 'resourceGroup'

@description('Azure region. The subscription policy currently permits Sweden Central.')
param location string = resourceGroup().location

@description('Name for the replacement app in the standard workload-profiles environment.')
param appName string = 'bloomberg-terminal-api-std'

@description('Name for the parallel standard workload-profiles environment.')
param environmentName string = 'bloomberg-terminal-api-std-env'

@description('Existing user-state storage account to preserve stored watchlists and OAuth credentials.')
param storageAccountName string = 'btstatedsbmwhylmp2z4'

@description('Public Pages URL, including repository path when using a project site.')
param frontendUrl string = 'https://reallukasal.github.io/BloombergTerminal/'

@description('Comma-separated GitHub logins allowed to use the API.')
param githubOwnerAllowlist string = 'reallukasal'

@description('Public image in GHCR. Make the package public after its first publication.')
param containerImage string = 'ghcr.io/reallukasal/bloombergterminal-api:latest'

@secure()
param githubClientId string

@secure()
param githubClientSecret string

@secure()
param sessionSecret string

@secure()
param alpacaApiKey string

@secure()
param alpacaApiSecret string

@secure()
param fredApiKey string

var tableRoleDefinitionId = subscriptionResourceId('Microsoft.Authorization/roleDefinitions', '0a9a7e1f-b9d0-4cc4-a60d-0319b160aaa3')
var appSecrets = concat(
  empty(githubClientSecret) ? [] : [{ name: 'github-client-secret', value: githubClientSecret }],
  empty(sessionSecret) ? [] : [{ name: 'session-secret', value: sessionSecret }],
  empty(alpacaApiKey) ? [] : [{ name: 'alpaca-api-key', value: alpacaApiKey }],
  empty(alpacaApiSecret) ? [] : [{ name: 'alpaca-api-secret', value: alpacaApiSecret }],
  empty(fredApiKey) ? [] : [{ name: 'fred-api-key', value: fredApiKey }]
)
var appEnvironment = concat(
  [
    { name: 'NODE_ENV', value: 'production' }
    { name: 'PORT', value: '8080' }
    { name: 'FRONTEND_URL', value: frontendUrl }
    { name: 'GITHUB_OWNER_ALLOWLIST', value: githubOwnerAllowlist }
    { name: 'GITHUB_CLIENT_ID', value: githubClientId }
    { name: 'AZURE_STORAGE_ACCOUNT_URL', value: 'https://${storage.name}.table.${environment().suffixes.storage}' }
    { name: 'AZURE_STORAGE_TABLE_NAME', value: 'userstate' }
    { name: 'AZURE_MANAGED_IDENTITY', value: 'true' }
  ],
  empty(githubClientSecret) ? [] : [{ name: 'GITHUB_CLIENT_SECRET', secretRef: 'github-client-secret' }],
  empty(sessionSecret) ? [] : [{ name: 'SESSION_SECRET', secretRef: 'session-secret' }],
  empty(alpacaApiKey) ? [] : [{ name: 'ALPACA_API_KEY', secretRef: 'alpaca-api-key' }],
  empty(alpacaApiSecret) ? [] : [{ name: 'ALPACA_API_SECRET', secretRef: 'alpaca-api-secret' }],
  empty(fredApiKey) ? [] : [{ name: 'FRED_API_KEY', secretRef: 'fred-api-key' }]
)

resource storage 'Microsoft.Storage/storageAccounts@2023-05-01' = {
  name: storageAccountName
  location: location
  kind: 'StorageV2'
  sku: { name: 'Standard_LRS' }
  properties: {
    accessTier: 'Hot'
    allowBlobPublicAccess: false
    allowSharedKeyAccess: false
    defaultToOAuthAuthentication: true
    minimumTlsVersion: 'TLS1_2'
    publicNetworkAccess: 'Enabled'
    supportsHttpsTrafficOnly: true
  }
}

resource tableService 'Microsoft.Storage/storageAccounts/tableServices@2023-05-01' = {
  parent: storage
  name: 'default'
}

resource userState 'Microsoft.Storage/storageAccounts/tableServices/tables@2023-05-01' = {
  parent: tableService
  name: 'userstate'
}

resource containerAppsEnvironment 'Microsoft.App/managedEnvironments@2026-07-01' = {
  name: environmentName
  location: location
  properties: {
    environmentMode: 'WorkloadProfiles'
    publicNetworkAccess: 'Enabled'
    peerAuthentication: { mtls: { enabled: false } }
    peerTrafficConfiguration: { encryption: { enabled: false } }
    workloadProfiles: [
      { name: 'Consumption', workloadProfileType: 'Consumption' }
    ]
  }
}

resource app 'Microsoft.App/containerApps@2024-03-01' = {
  name: appName
  location: location
  identity: { type: 'SystemAssigned' }
  properties: {
    environmentId: containerAppsEnvironment.id
    workloadProfileName: 'Consumption'
    configuration: {
      activeRevisionsMode: 'Single'
      secrets: appSecrets
      ingress: {
        external: true
        targetPort: 8080
        transport: 'auto'
        allowInsecure: false
        traffic: [{ latestRevision: true, weight: 100 }]
      }
    }
    template: {
      containers: [
        {
          name: 'api'
          image: containerImage
          resources: { cpu: json('0.5'), memory: '1Gi' }
          env: appEnvironment
          probes: [
            {
              type: 'Liveness'
              httpGet: { path: '/healthz', port: 8080, scheme: 'HTTP' }
              initialDelaySeconds: 10
              periodSeconds: 30
              timeoutSeconds: 5
              failureThreshold: 3
            }
            {
              type: 'Readiness'
              httpGet: { path: '/healthz', port: 8080, scheme: 'HTTP' }
              initialDelaySeconds: 5
              periodSeconds: 10
              timeoutSeconds: 5
              failureThreshold: 3
            }
          ]
        }
      ]
      scale: {
        minReplicas: 0
        maxReplicas: 1
        rules: [
          { name: 'http-concurrency', http: { metadata: { concurrentRequests: '40' } } }
        ]
      }
    }
  }
}

resource tableDataRole 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(storage.id, app.id, tableRoleDefinitionId)
  scope: storage
  properties: {
    roleDefinitionId: tableRoleDefinitionId
    principalId: app.identity.principalId
    principalType: 'ServicePrincipal'
  }
}

output apiUrl string = 'https://${appName}.${containerAppsEnvironment.properties.defaultDomain}'
output githubOAuthCallbackUrl string = 'https://${appName}.${containerAppsEnvironment.properties.defaultDomain}/api/auth/callback'
output storageAccountName string = storage.name
output storageTableEndpoint string = 'https://${storage.name}.table.${environment().suffixes.storage}'
